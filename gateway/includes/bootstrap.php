<?php

$config = require dirname(__DIR__) . '/config.php';

$debug = $config['app']['debug'] ?? false;

if ($debug) {
    error_reporting(E_ALL);
    ini_set('display_errors', '1');
    ini_set('display_startup_errors', '1');
} else {
    error_reporting(E_ALL);
    ini_set('display_errors', '0');
    ini_set('display_startup_errors', '0');
    ini_set('log_errors', '1');
}

date_default_timezone_set($config['app']['timezone']);

require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/db.php';
require_once dirname(__DIR__) . '/vendor/autoload.php';

if (PHP_SAPI !== 'cli') {
    sendFrameHeaders($config);
}
