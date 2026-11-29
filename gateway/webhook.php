<?php

require_once __DIR__ . '/includes/bootstrap.php';

$payload = file_get_contents('php://input');
$signature = $_SERVER['HTTP_X_RAZORPAY_SIGNATURE'] ?? '';

if ($payload === '' || $signature === '') {
    http_response_code(400);
    echo 'Missing payload or signature';
    exit;
}

try {
    $api = new Razorpay\Api\Api(
        $config['razorpay']['key_id'],
        $config['razorpay']['key_secret']
    );

    $api->utility->verifyWebhookSignature(
        $payload,
        $signature,
        $config['razorpay']['webhook_secret']
    );

    $event = json_decode($payload, true);
    $eventName = $event['event'] ?? 'unknown';

    $pdo = getDbConnection($config);

    $orderId = null;
    if (isset($event['payload']['payment']['entity']['notes']['order_id'])) {
        $orderId = $event['payload']['payment']['entity']['notes']['order_id'];
    } elseif (isset($event['payload']['order']['entity']['receipt'])) {
        $orderId = $event['payload']['order']['entity']['receipt'];
    }

    $logStmt = $pdo->prepare(
        'INSERT INTO webhook_logs (event, payload, order_id) VALUES (?, ?, ?)'
    );
    $logStmt->execute([$eventName, $payload, $orderId]);

    if ($eventName === 'payment.captured') {
        $paymentEntity = $event['payload']['payment']['entity'] ?? [];
        $razorpayPaymentId = $paymentEntity['id'] ?? '';
        $razorpayOrderId = $paymentEntity['order_id'] ?? '';

        if ($orderId === '' || $orderId === null) {
            $orderId = $paymentEntity['notes']['order_id'] ?? null;
        }

        if ($orderId && $razorpayPaymentId) {
            $payment = getPaymentByOrderId($pdo, $orderId);

            if ($payment && $payment['status'] !== 'paid') {
                if ($payment['razorpay_order_id'] === $razorpayOrderId || $payment['razorpay_order_id'] === null) {
                    markPaymentPaid($pdo, $orderId, $razorpayPaymentId, null, true);
                }
            }
        }
    }

    if ($eventName === 'payment.failed') {
        $paymentEntity = $event['payload']['payment']['entity'] ?? [];
        $failedOrderId = $paymentEntity['notes']['order_id'] ?? $orderId;

        if ($failedOrderId) {
            $stmt = $pdo->prepare(
                'UPDATE payments SET status = "failed", updated_at = NOW() WHERE order_id = ? AND status = "pending"'
            );
            $stmt->execute([$failedOrderId]);
        }
    }

    http_response_code(200);
    echo 'OK';
} catch (Razorpay\Api\Errors\SignatureVerificationError $e) {
    http_response_code(400);
    echo 'Invalid signature';
} catch (Throwable $e) {
    http_response_code(500);
    echo 'Webhook processing error';
}
