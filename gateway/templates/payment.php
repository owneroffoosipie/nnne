<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?= htmlspecialchars($appName) ?> — Payment</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="assets/css/style.css">
    <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
</head>
<body>
    <div id="iframe-notice" class="iframe-notice" hidden>
        <div class="iframe-notice-card">
            <h2>Open payment</h2>
            <p>Open this page in a new tab to complete payment.</p>
            <a id="iframe-open-link" class="btn-pay" href="#" target="_blank" rel="noopener noreferrer">Open payment page</a>
        </div>
    </div>

    <div class="page" id="payment-page">
        <div class="card card-simple">
            <div class="card-top">
                <h1><?= htmlspecialchars($appName) ?></h1>
                <p>Pro Plan Subscription</p>
            </div>

            <div class="card-body">
                <div class="pay-amount"><?= htmlspecialchars($formattedAmount) ?></div>
                <p class="pay-order">Order #<?= htmlspecialchars($orderId) ?></p>

                <button type="button" id="pay-btn" class="btn-pay">
                    <span class="btn-text">Pay now</span>
                    <span class="btn-loader">
                        <span class="spinner"></span>
                        Opening checkout...
                    </span>
                </button>
            </div>
        </div>
    </div>

    <div id="toast" class="toast" hidden></div>

    <script>
        (function () {
            if (window.self === window.top) return;
            document.getElementById('iframe-notice').hidden = false;
            document.getElementById('payment-page').hidden = true;
            document.getElementById('iframe-open-link').href = window.location.href;
        })();
    </script>
    <script>
        window.PAYMENT_CONFIG = {
            orderId: <?= json_encode($orderId) ?>,
            amount: <?= json_encode($amount) ?>,
            currency: <?= json_encode($currency) ?>,
            keyId: <?= json_encode($razorpayKeyId) ?>,
            appName: <?= json_encode($appName) ?>,
            description: <?= json_encode($description) ?>,
            customer: <?= json_encode($customer) ?>,
            createOrderUrl: 'api/create_order.php',
            verifyUrl: 'api/verify.php',
            autoStart: true
        };
    </script>
    <script src="assets/js/payment.js"></script>
</body>
</html>
