<?php

require_once dirname(__DIR__) . '/includes/bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(['success' => false, 'message' => 'Method not allowed'], 405);
}

$input = json_decode(file_get_contents('php://input'), true) ?? [];
$orderId = sanitizeOrderId($input['order_id'] ?? '');

if ($orderId === '') {
    jsonResponse(['success' => false, 'message' => 'Order ID is required'], 400);
}

$amount = (int) $config['payment']['amount'];
$currency = $config['payment']['currency'];

try {
    $pdo = getDbConnection($config);
    $existing = getPaymentByOrderId($pdo, $orderId);

    if ($existing && $existing['status'] === 'paid') {
        jsonResponse([
            'success'      => true,
            'already_paid' => true,
            'redirect_url' => buildSuccessRedirectUrl($config, $orderId),
        ]);
    }

    $api = new Razorpay\Api\Api(
        $config['razorpay']['key_id'],
        $config['razorpay']['key_secret']
    );

    $razorpayOrder = $api->order->create([
        'amount'   => $amount,
        'currency' => $currency,
        'receipt'  => $orderId,
        'notes'    => [
            'order_id' => $orderId,
        ],
    ]);

    $customerEmail = trim((string) ($input['email'] ?? ''));
    $customerPhone = trim((string) ($input['mobile'] ?? $input['phone'] ?? ''));

    if ($existing) {
        $stmt = $pdo->prepare(
            'UPDATE payments SET razorpay_order_id = ?, amount = ?, currency = ?, status = "pending",
             customer_email = COALESCE(NULLIF(?, ""), customer_email),
             customer_phone = COALESCE(NULLIF(?, ""), customer_phone),
             updated_at = NOW() WHERE order_id = ?'
        );
        $stmt->execute([$razorpayOrder['id'], $amount, $currency, $customerEmail, $customerPhone, $orderId]);
    } else {
        $stmt = $pdo->prepare(
            'INSERT INTO payments (order_id, razorpay_order_id, amount, currency, status, customer_email, customer_phone)
             VALUES (?, ?, ?, ?, "pending", ?, ?)'
        );
        $stmt->execute([$orderId, $razorpayOrder['id'], $amount, $currency, $customerEmail ?: null, $customerPhone ?: null]);
    }

    $customerName = trim((string) ($input['name'] ?? ''));

    jsonResponse([
        'success'           => true,
        'razorpay_order_id' => $razorpayOrder['id'],
        'amount'            => $amount,
        'currency'          => $currency,
        'key_id'            => $config['razorpay']['key_id'],
        'name'              => $config['payment']['name'],
        'description'       => $config['payment']['description'],
        'prefill'           => [
            'name'    => $customerName,
            'email'   => $customerEmail,
            'contact' => $customerPhone,
        ],
    ]);
} catch (Throwable $e) {
    $message = ($config['app']['debug'] ?? false)
        ? $e->getMessage()
        : 'Failed to create payment order';
    jsonResponse(['success' => false, 'message' => $message], 500);
}
