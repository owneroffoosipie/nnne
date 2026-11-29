<?php

// Payment Gateway Configuration - VPS

return array(
    "db" => array(
        "host" => "127.0.0.1",
        "port" => 3306,
        "name" => "gateway",
        "user" => "gateway",
        "password" => "gateway890@",
        "charset" => "utf8mb4"
    ),
    "razorpay" => array(
        "key_id" => "rzp_test_SyiOViRU1VHmFL",
        "key_secret" => "LePByFJaWv6I0bsG2YC099ds",
        "webhook_secret" => "your_webhook_secret"
    ),
    "payment" => array(
        "amount" => 49900,
        "currency" => "INR",
        "name" => "Paper x trade",
        "description" => "Pro Plan Subscription",
        "logo" => ""
    ),
    "plan" => array(
        "name" => "Pro Plan",
        "badge" => "Most Popular",
        "period" => "month",
        "description" => "Everything you need to practice, learn, and master trading.",
        "features" => array(
            "Unlimited paper trades",
            "Real-time market data",
            "Advanced charting tools",
            "Portfolio analytics",
            "Trade journal and insights",
            "Priority email support"
        )
    ),
    // After Razorpay payment, user is sent here WITH ?order_id=...
    "redirect" => array(
        "success_url" => "https://paperxtrade.xyz/dashboard/subscription/success"
    ),
    "app" => array(
        "name" => "Paper x trade",
        "tagline" => "Practice trading. Master the markets.",
        "description" => "The smartest paper trading platform to build confidence before you invest real capital.",
        "base_url" => "https://codydeveloper.xyz",
        "timezone" => "Asia/Kolkata",
        "frame_ancestors" => array("*"),
        "debug" => true
    )
);
