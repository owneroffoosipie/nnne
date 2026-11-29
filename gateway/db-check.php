<?php

/**
 * One-time database test. DELETE after fixing DB.
 */

require_once __DIR__ . '/includes/bootstrap.php';

header('Content-Type: text/plain; charset=UTF-8');

$db = $config['db'];

echo "Testing MySQL connection...\n\n";
echo "Host:     {$db['host']}\n";
echo "Database: {$db['name']}\n";
echo "User:     {$db['user']}\n\n";

try {
    $pdo = getDbConnection($config);
    $pdo->query('SELECT 1');
    echo "SUCCESS — Database connected.\n\n";

    $tables = $pdo->query("SHOW TABLES LIKE 'payments'")->fetch();
    echo $tables
        ? "SUCCESS — 'payments' table exists.\n"
        : "WARNING — Import database.sql: mysql -u root -p gateway < database.sql\n";
} catch (Throwable $e) {
    echo "FAILED — " . $e->getMessage() . "\n\n";
    echo "VPS fix (SSH into your server):\n";
    echo "  mysql -u root -p < setup-vps.sql\n";
    echo "  mysql -u root -p gateway < database.sql\n";
}
