-- Landing page FAQs (managed from admin settings)

CREATE TABLE IF NOT EXISTS landing_faqs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  question VARCHAR(512) NOT NULL,
  answer TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_landing_faq_active_sort (is_active, sort_order, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO landing_faqs (question, answer, sort_order) VALUES
  (
    'What markets can I trade on this platform?',
    'You can trade NSE & BSE stocks, F&O (options & futures), MCX commodities, crypto, forex, global indices, and US stocks — all from one unified dashboard.',
    1
  ),
  (
    'How does margin/leverage work?',
    'Intraday leverage varies by segment (up to 500× on select NSE futures, 200× on forex/comex, and configurable per segment in admin settings). Only the required margin is blocked from your wallet while the position is open.',
    2
  ),
  (
    'Are limit orders and SL/TP supported?',
    'Yes. Place buy/sell limit orders, stop-loss, and take-profit from the watchlist, portfolio, or dedicated buy/sell pages. Orders are monitored in real time and execute automatically when price hits your level.',
    3
  ),
  (
    'How do deposits and withdrawals work?',
    'Submit a deposit request from your wallet with payment proof. Withdrawals are processed after admin approval. Support channels (Telegram, WhatsApp, phone) are listed in the app profile.',
    4
  ),
  (
    'Is paper trading available?',
    'If enabled by your broker/admin, paper mode lets you practice with virtual balance using live market prices — ideal for learning before trading with real funds.',
    5
  );
