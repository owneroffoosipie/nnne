<?php

function jsonResponse(array $data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json');
    echo json_encode($data);
    exit;
}

function formatAmount(int $paise, string $currency = 'INR'): string
{
    if ($currency === 'INR') {
        return '₹' . number_format($paise / 100, 2);
    }

    return number_format($paise / 100, 2) . ' ' . $currency;
}

function sanitizeOrderId(string $orderId): string
{
    return preg_replace('/[^a-zA-Z0-9_\-]/', '', $orderId) ?? '';
}

function generateSubscriptionOrderId(): string
{
    return 'PXT-' . time() . '-' . random_int(1000, 9999);
}

function resolveCustomerFromRequest(): array
{
    $mobile = $_GET['mobile'] ?? $_GET['phone'] ?? '';

    return [
        'name'   => trim((string) ($_GET['name'] ?? '')),
        'email'  => trim((string) ($_GET['email'] ?? '')),
        'mobile' => preg_replace('/[^0-9+]/', '', (string) $mobile) ?? '',
    ];
}

function resolveOrderIdFromRequest(): string
{
    $orderId = sanitizeOrderId($_GET['order_id'] ?? '');
    if ($orderId !== '') {
        return $orderId;
    }

    $queryString = $_SERVER['QUERY_STRING'] ?? '';
    if ($queryString !== '' && preg_match('/(?:^|&)order_id=([a-zA-Z0-9_\-]+)/', $queryString, $matches)) {
        return sanitizeOrderId($matches[1]);
    }

    // Handles malformed URLs like index.php?=order_id=7834298
    if ($queryString !== '' && preg_match('/=order_id=([a-zA-Z0-9_\-]+)/', $queryString, $matches)) {
        return sanitizeOrderId($matches[1]);
    }

    return '';
}

function buildSuccessRedirectUrl(array $config, string $orderId): string
{
    $base = rtrim($config['redirect']['success_url'], '/');
    $separator = str_contains($base, '?') ? '&' : '?';

    return $base . $separator . 'order_id=' . urlencode($orderId);
}

function sendFrameHeaders(array $config): void
{
    $ancestors = $config['app']['frame_ancestors'] ?? ['*'];
    $policy = implode(' ', array_map(
        static fn (string $origin): string => $origin === '*' ? '*' : $origin,
        $ancestors
    ));

    header('Content-Security-Policy: frame-ancestors ' . $policy);
    header_remove('X-Frame-Options');
}

function redirectToUrl(string $url): void
{
    $escaped = htmlspecialchars($url, ENT_QUOTES, 'UTF-8');
    $jsEscaped = json_encode($url, JSON_UNESCAPED_SLASHES);

    http_response_code(200);
    header('Content-Type: text/html; charset=UTF-8');
    echo '<!DOCTYPE html><html><head>';
    echo '<meta charset="UTF-8">';
    echo '<meta http-equiv="refresh" content="0;url=' . $escaped . '">';
    echo '</head><body>';
    echo '<script>window.location.replace(' . $jsEscaped . ');</script>';
    echo '<p>Redirecting… <a href="' . $escaped . '">Click here</a> if you are not redirected.</p>';
    echo '</body></html>';
    exit;
}

function getPaymentByOrderId(PDO $pdo, string $orderId): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM payments WHERE order_id = ? LIMIT 1');
    $stmt->execute([$orderId]);

    $row = $stmt->fetch();
    return $row ?: null;
}

function markPaymentPaid(
    PDO $pdo,
    string $orderId,
    string $razorpayPaymentId,
    ?string $razorpaySignature = null,
    bool $fromWebhook = false
): bool {
    $sql = 'UPDATE payments SET
        status = "paid",
        razorpay_payment_id = ?,
        razorpay_signature = COALESCE(?, razorpay_signature),
        webhook_received = CASE WHEN ? = 1 THEN 1 ELSE webhook_received END,
        paid_at = COALESCE(paid_at, NOW()),
        updated_at = NOW()
    WHERE order_id = ? AND status != "paid"';

    $stmt = $pdo->prepare($sql);
    $stmt->execute([
        $razorpayPaymentId,
        $razorpaySignature,
        $fromWebhook ? 1 : 0,
        $orderId,
    ]);

    return $stmt->rowCount() > 0;
}
