<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?= htmlspecialchars($appName) ?> — Subscribe to Pro Plan</title>
    <meta name="description" content="<?= htmlspecialchars($description) ?>">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="assets/css/home.css">
</head>
<body>
    <header class="header">
        <div class="container header-inner">
            <a href="index.php" class="logo">
                <span class="logo-mark">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/>
                        <polyline points="16 7 22 7 22 13"/>
                    </svg>
                </span>
                <span class="logo-text">Paper <span class="logo-x">x</span> trade</span>
            </a>
            <a href="#subscribe" class="header-cta">Get Pro</a>
        </div>
    </header>

    <main>
        <section class="hero">
            <div class="container hero-grid">
                <div class="hero-content">
                    <span class="pill">Paper Trading Platform</span>
                    <h1><?= htmlspecialchars($tagline) ?></h1>
                    <p class="hero-desc"><?= htmlspecialchars($description) ?></p>
                    <div class="hero-actions">
                        <a href="#subscribe" class="btn btn-primary">Subscribe to Pro</a>
                        <a href="#features" class="btn btn-ghost">See features</a>
                    </div>
                    <div class="hero-stats">
                        <div class="stat">
                            <strong>10K+</strong>
                            <span>Active traders</span>
                        </div>
                        <div class="stat">
                            <strong>₹0</strong>
                            <span>Risk while learning</span>
                        </div>
                        <div class="stat">
                            <strong>24/7</strong>
                            <span>Market practice</span>
                        </div>
                    </div>
                </div>
                <div class="hero-visual">
                    <div class="chart-card">
                        <div class="chart-header">
                            <span>NIFTY 50 · Paper</span>
                            <span class="chart-up">+2.4%</span>
                        </div>
                        <div class="chart-body">
                            <svg class="chart-line" viewBox="0 0 300 120" preserveAspectRatio="none">
                                <defs>
                                    <linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stop-color="#2563eb" stop-opacity="0.25"/>
                                        <stop offset="100%" stop-color="#2563eb" stop-opacity="0"/>
                                    </linearGradient>
                                </defs>
                                <path d="M0,90 L30,75 L60,80 L90,55 L120,60 L150,35 L180,40 L210,25 L240,30 L270,15 L300,20 L300,120 L0,120 Z" fill="url(#chartFill)"/>
                                <path d="M0,90 L30,75 L60,80 L90,55 L120,60 L150,35 L180,40 L210,25 L240,30 L270,15 L300,20" fill="none" stroke="#2563eb" stroke-width="2.5"/>
                            </svg>
                        </div>
                        <div class="chart-footer">
                            <div><small>Portfolio</small><strong>₹1,24,500</strong></div>
                            <div><small>Today's P&amp;L</small><strong class="profit">+₹3,240</strong></div>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <section class="features" id="features">
            <div class="container">
                <div class="section-head">
                    <h2>Built for serious learners</h2>
                    <p>Practice like it's real. Learn without losing a rupee.</p>
                </div>
                <div class="features-grid">
                    <?php
                    $icons = [
                        '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>',
                        '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
                        '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
                        '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>',
                        '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
                        '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>',
                    ];
                    foreach ($plan['features'] as $i => $feature):
                    ?>
                    <div class="feature-card">
                        <div class="feature-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <?= $icons[$i % count($icons)] ?>
                            </svg>
                        </div>
                        <h3><?= htmlspecialchars($feature) ?></h3>
                    </div>
                    <?php endforeach; ?>
                </div>
            </div>
        </section>

        <section class="steps">
            <div class="container">
                <div class="section-head">
                    <h2>Start in 3 simple steps</h2>
                </div>
                <div class="steps-grid">
                    <div class="step">
                        <span class="step-num">1</span>
                        <h3>Subscribe to Pro</h3>
                        <p>Choose the plan and enter your details below.</p>
                    </div>
                    <div class="step">
                        <span class="step-num">2</span>
                        <h3>Secure payment</h3>
                        <p>Pay safely via Razorpay — UPI, cards, netbanking.</p>
                    </div>
                    <div class="step">
                        <span class="step-num">3</span>
                        <h3>Start trading</h3>
                        <p>Get instant access to your Paper x trade Pro account.</p>
                    </div>
                </div>
            </div>
        </section>

        <section class="subscribe" id="subscribe">
            <div class="container">
                <div class="subscribe-grid">
                    <div class="plan-card">
                        <?php if (!empty($plan['badge'])): ?>
                        <span class="plan-badge"><?= htmlspecialchars($plan['badge']) ?></span>
                        <?php endif; ?>
                        <h2><?= htmlspecialchars($plan['name']) ?></h2>
                        <p class="plan-desc"><?= htmlspecialchars($plan['description']) ?></p>
                        <div class="plan-price">
                            <span class="price"><?= htmlspecialchars($formattedAmount) ?></span>
                            <span class="period"><?= htmlspecialchars($periodLabel) ?></span>
                        </div>
                        <ul class="plan-features">
                            <?php foreach ($plan['features'] as $feature): ?>
                            <li>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                                    <polyline points="20 6 9 17 4 12"/>
                                </svg>
                                <?= htmlspecialchars($feature) ?>
                            </li>
                            <?php endforeach; ?>
                        </ul>
                    </div>

                    <div class="subscribe-form-card">
                        <h3>Subscribe now</h3>
                        <p>Enter your details to proceed to secure checkout.</p>
                        <form action="subscribe.php" method="POST" class="subscribe-form">
                            <div class="field">
                                <label for="name">Full name</label>
                                <input type="text" id="name" name="name" placeholder="Your name" required autocomplete="name">
                            </div>
                            <div class="field">
                                <label for="email">Email address</label>
                                <input type="email" id="email" name="email" placeholder="you@example.com" required autocomplete="email">
                            </div>
                            <button type="submit" class="btn btn-primary btn-block">
                                Continue to payment — <?= htmlspecialchars($formattedAmount) ?><?= htmlspecialchars($periodLabel) ?>
                            </button>
                        </form>
                        <div class="secure-note">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <rect x="3" y="11" width="18" height="11" rx="2"/>
                                <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                            </svg>
                            Secured by Razorpay · Cancel anytime
                        </div>
                    </div>
                </div>
            </div>
        </section>
    </main>

    <footer class="footer">
        <div class="container footer-inner">
            <div class="footer-brand">
                <span class="logo-text">Paper <span class="logo-x">x</span> trade</span>
                <p>Practice trading. Master the markets.</p>
            </div>
            <p class="footer-copy">&copy; <?= date('Y') ?> Paper x trade. All rights reserved.</p>
        </div>
    </footer>
</body>
</html>
