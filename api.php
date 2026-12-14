<?php
// =============================================================
// api.php — URL Shortener API
// GET  ?action=list  → daftar semua link
// POST                → buat link baru (shorten)
// =============================================================

define('DB_HOST', 'localhost');
define('DB_NAME', 'pwegpszr_shortener');   // ← ganti ini
define('DB_USER', 'pwegpszr_neonal');    // ← ganti ini
define('DB_PASS', 'NeonalPlayinDBUSER25!');    // ← ganti ini
define('DB_CHARSET', 'utf8mb4');

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function getDB(): PDO {
    $dsn = sprintf('mysql:host=%s;dbname=%s;charset=%s', DB_HOST, DB_NAME, DB_CHARSET);
    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ];
    try {
        return new PDO($dsn, DB_USER, DB_PASS, $options);
    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(['error' => 'Koneksi database gagal.']);
        exit;
    }
}

function sanitize(string $str): string {
    return htmlspecialchars(strip_tags(trim($str)), ENT_QUOTES | ENT_HTML5, 'UTF-8');
}

// ── Generate alias random (6 karakter alfanumerik) ──
function generateRandomAlias(PDO $db): string {
    $chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    do {
        $alias = '';
        for ($i = 0; $i < 6; $i++) {
            $alias .= $chars[random_int(0, strlen($chars) - 1)];
        }
        // Pastikan belum dipakai
        $stmt = $db->prepare('SELECT id FROM links WHERE alias = :alias');
        $stmt->execute([':alias' => $alias]);
    } while ($stmt->fetch());

    return $alias;
}

// ── Validasi format alias custom ──
function isValidAlias(string $alias): bool {
    // Hanya huruf, angka, strip, underscore. 2-30 karakter.
    return (bool) preg_match('/^[a-zA-Z0-9_-]{2,30}$/', $alias);
}

// ── Validasi URL ──
function isValidUrl(string $url): bool {
    return filter_var($url, FILTER_VALIDATE_URL) !== false
        && (str_starts_with($url, 'http://') || str_starts_with($url, 'https://'));
}

// Daftar alias yang tidak boleh dipakai (bentrok sama file/folder sistem)
const RESERVED_ALIASES = ['api', 'admin', 'index', 'assets', 'style', 'script', 'redirect'];

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET' && ($_GET['action'] ?? '') === 'list') {
    // ── GET: Daftar semua link, terbaru duluan ──
    $db   = getDB();
    $stmt = $db->prepare(
        'SELECT id, alias, original_url, clicks, created_at
         FROM links
         ORDER BY created_at DESC
         LIMIT 100'
    );
    $stmt->execute();
    $rows = $stmt->fetchAll();

    $safe = array_map(function ($row) {
        return [
            'id'           => (int) $row['id'],
            'alias'        => sanitize($row['alias']),
            'original_url' => sanitize($row['original_url']),
            'clicks'       => (int) $row['clicks'],
            'created_at'   => $row['created_at'],
        ];
    }, $rows);

    echo json_encode(['success' => true, 'data' => $safe]);

} elseif ($method === 'POST') {
    // ── POST: Buat link baru ──
    $body = json_decode(file_get_contents('php://input'), true);

    $originalUrl  = trim($body['url']   ?? '');
    $customAlias  = trim($body['alias'] ?? '');

    if (empty($originalUrl)) {
        http_response_code(400);
        echo json_encode(['error' => 'URL wajib diisi.']);
        exit;
    }

    if (!isValidUrl($originalUrl)) {
        http_response_code(400);
        echo json_encode(['error' => 'URL tidak valid. Pastikan diawali http:// atau https://']);
        exit;
    }

    $db = getDB();

    if (!empty($customAlias)) {
        // User mau custom alias
        if (!isValidAlias($customAlias)) {
            http_response_code(400);
            echo json_encode(['error' => 'Alias hanya boleh huruf, angka, - dan _, panjang 2-30 karakter.']);
            exit;
        }

        if (in_array(strtolower($customAlias), RESERVED_ALIASES, true)) {
            http_response_code(400);
            echo json_encode(['error' => 'Alias ini tidak boleh dipakai, coba yang lain.']);
            exit;
        }

        // Cek apakah alias sudah dipakai
        $check = $db->prepare('SELECT id FROM links WHERE alias = :alias');
        $check->execute([':alias' => $customAlias]);
        if ($check->fetch()) {
            http_response_code(409);
            echo json_encode(['error' => 'Alias ini sudah dipakai, coba yang lain.']);
            exit;
        }

        $alias = $customAlias;
    } else {
        // Generate random alias
        $alias = generateRandomAlias($db);
    }

    $stmt = $db->prepare(
        'INSERT INTO links (alias, original_url) VALUES (:alias, :url)'
    );
    $stmt->execute([
        ':alias' => $alias,
        ':url'   => $originalUrl,
    ]);

    http_response_code(201);
    echo json_encode([
        'success' => true,
        'alias'   => $alias,
    ]);

} else {
    http_response_code(405);
    echo json_encode(['error' => 'Method tidak diizinkan.']);
}
