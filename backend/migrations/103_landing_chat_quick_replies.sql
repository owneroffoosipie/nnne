-- Premade Q&A for landing page floating help chat (before live agent)

CREATE TABLE IF NOT EXISTS landing_chat_quick_replies (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  question VARCHAR(512) NOT NULL,
  answer TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_landing_chat_qr_active_sort (is_active, sort_order, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO landing_chat_quick_replies (question, answer, sort_order) VALUES
  (
    'How do I open an account?',
    'Tap Sign up, enter your details, and verify your mobile/email. After login you can complete KYC from Profile and start trading once approved.',
    1
  ),
  (
    'Which markets can I trade?',
    'Trade NSE F&O, MCX commodities, crypto, forex, global indices, and US stocks from one wallet and dashboard.',
    2
  ),
  (
    'How do deposits and withdrawals work?',
    'Deposit from Wallet with payment proof for admin approval. Withdrawals are submitted from Wallet and processed after review.',
    3
  ),
  (
    'Need help with something else?',
    'Browse the answers above. If you still need help, tap “Talk to live agent” to chat with our support team (login required).',
    4
  );
