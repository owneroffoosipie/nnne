<?php

require_once dirname(__DIR__) . '/includes/bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(['success' => false, 'message' => 'Method not allowed'], 405);
}

$input = json_decode(file_get_contents('php://input'), true) ?? [];

$orderId = sanitizeOrderId($input['order_id'] ?? '');
$razorpayOrderId = $input['razorpay_order_id'] ?? '';
$razorpayPaymentId = $input['razorpay_payment_id'] ?? '';
$razorpaySignature = $input['razorpay_signature'] ?? '';

if ($orderId === '' || $razorpayOrderId === '' || $razorpayPaymentId === '' || $razorpaySignature === '') {
    jsonResponse(['success' => false, 'message' => 'Missing payment verification data'], 400);
}

try {
    $api = new Razorpay\Api\Api(
        $config['razorpay']['key_id'],
        $config['razorpay']['key_secret']
    );

    $api->utility->verifyPaymentSignature([
        'razorpay_order_id'   => $razorpayOrderId,
        'razorpay_payment_id' => $razorpayPaymentId,
        'razorpay_signature'  => $razorpaySignature,
    ]);

    $pdo = getDbConnection($config);
    $payment = getPaymentByOrderId($pdo, $orderId);

    if (!$payment) {
        jsonResponse(['success' => false, 'message' => 'Payment record not found'], 404);
    }

    if ($payment['razorpay_order_id'] !== $razorpayOrderId) {
        jsonResponse(['success' => false, 'message' => 'Order mismatch'], 400);
    }

    markPaymentPaid($pdo, $orderId, $razorpayPaymentId, $razorpaySignature);

    jsonResponse([
        'success'      => true,
        'redirect_url' => buildSuccessRedirectUrl($config, $orderId),
    ]);
} catch (Razorpay\Api\Errors\SignatureVerificationError $e) {
    $pdo = getDbConnection($config);
    $stmt = $pdo->prepare('UPDATE payments SET status = "failed", updated_at = NOW() WHERE order_id = ? AND status = "pending"');
    $stmt->execute([$orderId]);

    jsonResponse(['success' => false, 'message' => 'Payment verification failed'], 400);
} catch (Throwable $e) {
    jsonResponse(['success' => false, 'message' => 'Verification error'], 500);
}
