(function () {
    'use strict';

    const config = window.PAYMENT_CONFIG;
    const payBtn = document.getElementById('pay-btn');
    const btnText = payBtn.querySelector('.btn-text');
    const btnLoader = payBtn.querySelector('.btn-loader');
    const toast = document.getElementById('toast');

    let isProcessing = false;

    btnLoader.hidden = true;

    function navigateTo(url) {
        window.location.replace(url);
    }

    function showToast(message, isError) {
        toast.textContent = message;
        toast.className = 'toast' + (isError ? ' error' : '') + ' show';
        toast.hidden = false;

        setTimeout(function () {
            toast.classList.remove('show');
            setTimeout(function () {
                toast.hidden = true;
            }, 300);
        }, 5000);
    }

    function setLoading(loading) {
        isProcessing = loading;
        payBtn.disabled = loading;
        btnText.hidden = loading;
        btnLoader.hidden = !loading;
    }

    async function createOrder() {
        const customer = config.customer || {};

        const response = await fetch(config.createOrderUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                order_id: config.orderId,
                name: customer.name || '',
                email: customer.email || '',
                mobile: customer.mobile || '',
            }),
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Failed to initialize payment');
        }

        if (data.already_paid && data.redirect_url) {
            navigateTo(data.redirect_url);
            return null;
        }

        return data;
    }

    async function verifyPayment(paymentData) {
        const response = await fetch(config.verifyUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                order_id: config.orderId,
                razorpay_order_id: paymentData.razorpay_order_id,
                razorpay_payment_id: paymentData.razorpay_payment_id,
                razorpay_signature: paymentData.razorpay_signature,
            }),
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Payment verification failed');
        }

        return data;
    }

    function openRazorpayCheckout(orderData) {
        return new Promise(function (resolve, reject) {
            const prefill = orderData.prefill || {};

            const options = {
                key: orderData.key_id,
                amount: orderData.amount,
                currency: orderData.currency,
                name: orderData.name,
                description: orderData.description,
                order_id: orderData.razorpay_order_id,
                prefill: {
                    name: prefill.name || '',
                    email: prefill.email || '',
                    contact: prefill.contact || '',
                },
                theme: { color: '#2563eb' },
                handler: function (response) {
                    resolve({
                        razorpay_order_id: response.razorpay_order_id,
                        razorpay_payment_id: response.razorpay_payment_id,
                        razorpay_signature: response.razorpay_signature,
                    });
                },
                modal: {
                    ondismiss: function () {
                        reject(new Error('Payment cancelled'));
                    },
                    escape: true,
                    confirm_close: true,
                },
            };

            const rzp = new Razorpay(options);

            rzp.on('payment.failed', function (response) {
                reject(new Error(response.error.description || 'Payment failed'));
            });

            rzp.open();
        });
    }

    async function handlePayment() {
        if (isProcessing) return;

        setLoading(true);

        try {
            const orderData = await createOrder();
            if (!orderData) return;

            setLoading(false);

            const paymentResult = await openRazorpayCheckout(orderData);

            setLoading(true);

            const verifyResult = await verifyPayment(paymentResult);

            showToast('Payment successful! Redirecting...');

            setTimeout(function () {
                navigateTo(verifyResult.redirect_url);
            }, 1200);
        } catch (err) {
            setLoading(false);

            if (err.message !== 'Payment cancelled') {
                showToast(err.message || 'Something went wrong', true);
            }
        }
    }

    payBtn.addEventListener('click', handlePayment);

    if (config.autoStart && window.self === window.top) {
        handlePayment();
    }
})();
