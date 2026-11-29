<?php

require_once dirname(__DIR__) . '/includes/bootstrap.php';

$orderId = '';

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $orderId = resolveOrderIdFromRequest();
} elseif ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $input = json_decode(file_get_contents('php://input'), true) ?? array();
    $orderId = sanitizeOrderId($input['order_id'] ?? '');
} else {
    jsonResponse(array(
        'success' => false,
        'message' => 'Method not allowed. Use GET or POST.',
    ), 405);
}

if ($orderId === '') {
    jsonResponse(array(
        'success' => false,
        'message' => 'order_id is required',
    ), 400);
}

try {
    $pdo = getDbConnection($config);
    $payment = getPaymentByOrderId($pdo, $orderId);

    if (!$payment) {
        jsonResponse(array(
            'success'  => false,
            'order_id' => $orderId,
            'status'   => 'not_found',
            'is_paid'  => false,
            'message'  => 'No payment record found for this order ID',
        ), 404);
    }

    $status = $payment['status'];
    $amount = (int) $payment['amount'];
    $currency = $payment['currency'];

    jsonResponse(array(
        'success'             => true,
        'order_id'            => $payment['order_id'],
        'status'              => $status,
        'is_paid'             => $status === 'paid',
        'amount'              => $amount,
        'currency'            => $currency,
        'amount_formatted'    => formatAmount($amount, $currency),
        'razorpay_order_id'   => $payment['razorpay_order_id'],
        'razorpay_payment_id' => $payment['razorpay_payment_id'],
        'customer_email'      => $payment['customer_email'],
        'customer_phone'      => $payment['customer_phone'],
        'paid_at'             => $payment['paid_at'],
        'created_at'          => $payment['created_at'],
        'updated_at'          => $payment['updated_at'],
    ));
} catch (Throwable $e) {
    $message = ($config['app']['debug'] ?? false)
        ? $e->getMessage()
        : 'Unable to check payment status';

    jsonResponse(array(
        'success' => false,
        'message' => $message,
    ), 500);
}
