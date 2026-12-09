import net from 'node:net';
/**
 * 提取请求来源 IP（兼容 ::ffff: IPv4-mapped IPv6 与本地回环）
 */
export function extractClientIp(remoteAddress) {
    if (!remoteAddress)
        return '';
    const trimmed = remoteAddress.trim();
    if (trimmed.startsWith('::ffff:')) {
        return trimmed.slice(7);
    }
    return trimmed;
}
/**
 * 判断 IPv4 地址是否属于本地回环或 RFC1918 私网段
 * - 127.0.0.0/8 (含 127.0.0.1)
 * - 10.0.0.0/8
 * - 172.16.0.0/12
 * - 192.168.0.0/16
 * - 169.254.0.0/16 (链路本地)
 */
function isPrivateIpv4(ip) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some(n => Number.isNaN(n) || n < 0 || n > 255)) {
        return false;
    }
    const [a, b] = parts;
    if (a === 127)
        return true;
    if (a === 10)
        return true;
    if (a === 172 && b >= 16 && b <= 31)
        return true;
    if (a === 192 && b === 168)
        return true;
    if (a === 169 && b === 254)
        return true;
    return false;
}
/**
 * 判断来源 IP 是否属于本地 / 内网访问
 */
export function isLocalOrPrivateIp(rawIp) {
    const ip = extractClientIp(rawIp);
    if (!ip)
        return false;
    if (ip === '::1' || ip === 'localhost')
        return true;
    if (net.isIPv4(ip)) {
        return isPrivateIpv4(ip);
    }
    if (net.isIPv6(ip)) {
        const lower = ip.toLowerCase();
        // ::1, fc00::/7 (ULA), fe80::/10 (Link-Local)
        if (lower === '::1')
            return true;
        if (lower.startsWith('fc') || lower.startsWith('fd'))
            return true;
        if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
            return true;
        }
    }
    return false;
}
/**
 * 解析真实客户端 IP：若直连来源为内网/本地 IP（例如经过 Nginx/1Panel 反向代理），
 * 则优先读取请求头中的 X-Real-IP。
 */
export function resolveClientIp(remoteAddress, headers) {
    const directIp = extractClientIp(remoteAddress);
    if (headers && (!directIp || isLocalOrPrivateIp(directIp))) {
        const rawRealIp = headers['x-real-ip'];
        const realIpStr = Array.isArray(rawRealIp) ? rawRealIp[0] : rawRealIp;
        if (typeof realIpStr === 'string' && realIpStr.trim()) {
            const normalized = extractClientIp(realIpStr.split(',')[0]);
            if (normalized)
                return normalized;
        }
    }
    return directIp;
}
