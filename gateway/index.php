<?php

require_once __DIR__ . '/includes/bootstrap.php';

$orderId = resolveOrderIdFromRequest();

if ($orderId === '') {
    http_response_code(400);
    $errorMessage = 'Missing order ID. Link must include ?order_id=YOUR_ORDER_ID';
    require __DIR__ . '/templates/error.php';
    exit;
}

$customer = resolveCustomerFromRequest();

try {
    $pdo = getDbConnection($config);
    $existingPayment = getPaymentByOrderId($pdo, $orderId);

    if ($existingPayment && $existingPayment['status'] === 'paid') {
        redirectToUrl(buildSuccessRedirectUrl($config, $orderId));
    }
} catch (Throwable $e) {
    if ($config['app']['debug'] ?? false) {
        http_response_code(500);
        $errorMessage = 'Database error: ' . $e->getMessage();
        require __DIR__ . '/templates/error.php';
        exit;
    }
}

$amount = (int) $config['payment']['amount'];
$currency = $config['payment']['currency'];
$formattedAmount = formatAmount($amount, $currency);
$razorpayKeyId = $config['razorpay']['key_id'];
$appName = $config['payment']['name'];
$description = $config['payment']['description'];

require __DIR__ . '/templates/payment.php';
