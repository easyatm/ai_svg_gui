import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';
const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    preserveOrder: true,
    trimValues: true,
    textNodeName: '#text'
});
/**
 * 递归提取节点内所有的文本内容，用作跳转边的展示标签
 */
function extractInnerText(children) {
    if (!Array.isArray(children))
        return '';
    const parts = [];
    for (const child of children) {
        if (!child || typeof child !== 'object')
            continue;
        const obj = child;
        if (typeof obj['#text'] === 'string') {
            const t = obj['#text'].trim();
            if (t)
                parts.push(t);
        }
        for (const [k, v] of Object.entries(obj)) {
            if (k === ':@' || k === '#text' || k === '#comment')
                continue;
            const nested = extractInnerText(v);
            if (nested)
                parts.push(nested);
        }
    }
    const combined = parts.join(' ').replace(/\s+/g, ' ').trim();
    return combined.length > 24 ? combined.slice(0, 22) + '…' : combined;
}
/**
 * 解析 viewBox / width / height
 */
function parseDimensions(attrs, defaultW = 1440, defaultH = 900) {
    const viewBox = typeof attrs?.['@_viewBox'] === 'string' ? attrs['@_viewBox'].trim() : '';
    let width = Number.parseFloat(String(attrs?.['@_width'] ?? ''));
    let height = Number.parseFloat(String(attrs?.['@_height'] ?? ''));
    if (viewBox) {
        const nums = viewBox.split(/[\s,]+/).map(Number);
        if (nums.length === 4 && nums.every((n) => !Number.isNaN(n))) {
            if (Number.isNaN(width) || width <= 0)
                width = nums[2];
            if (Number.isNaN(height) || height <= 0)
                height = nums[3];
        }
    }
    if (Number.isNaN(width) || width <= 0)
        width = defaultW;
    if (Number.isNaN(height) || height <= 0)
        height = defaultH;
    return {
        viewBox: viewBox || `0 0 ${width} ${height}`,
        width: Math.round(width),
        height: Math.round(height)
    };
}
/**
 * 将 SVG 内的 href 路径基于当前文件相对路径归一化为端内标准路径
 */
export function resolveSvgHref(currentFileRelPath, rawHref) {
    const trimmed = (rawHref || '').trim();
    if (!trimmed) {
        return { resolvedPath: null, ignored: true };
    }
    const lower = trimmed.toLowerCase();
    if (trimmed.startsWith('#') ||
        lower.startsWith('http://') ||
        lower.startsWith('https://') ||
        lower.startsWith('mailto:') ||
        lower.startsWith('tel:') ||
        lower.startsWith('javascript:') ||
        lower.startsWith('data:')) {
        return { resolvedPath: null, ignored: true };
    }
    const cleanHref = trimmed.split('#')[0].split('?')[0].replace(/\\/g, '/').trim();
    if (!cleanHref) {
        return { resolvedPath: null, ignored: true };
    }
    let normalized;
    if (cleanHref.startsWith('/')) {
        normalized = path.posix.normalize(cleanHref.replace(/^\/+/, ''));
    }
    else {
        const currentDir = path.posix.dirname(currentFileRelPath.replace(/\\/g, '/'));
        const base = currentDir === '.' ? '' : currentDir;
        normalized = path.posix.normalize(base ? `${base}/${cleanHref}` : cleanHref);
    }
    if (!normalized || normalized === '.' || normalized.startsWith('..') || normalized.startsWith('/')) {
        return { resolvedPath: null, ignored: false, error: '路径超出当前端根目录' };
    }
    if (!normalized.toLowerCase().endsWith('.svg')) {
        return { resolvedPath: normalized, ignored: false, error: '链接目标不是 .svg 文件' };
    }
    return { resolvedPath: normalized, ignored: false };
}
/**
 * 静态扫描单个 SVG 文件，提取尺寸、所有 <a> 跳链以及 data-action="back"
 */
export function parseSvgMetadata(svgContent, currentFileRelPath, existingFiles, defaultViewport) {
    const result = {
        dimensions: {
            viewBox: `0 0 ${defaultViewport?.width ?? 1440} ${defaultViewport?.height ?? 900}`,
            width: defaultViewport?.width ?? 1440,
            height: defaultViewport?.height ?? 900
        },
        links: [],
        hasBackAction: false,
        hasScript: /<\s*script[\s>]/i.test(svgContent)
    };
    let parsed;
    try {
        parsed = parser.parse(svgContent);
    }
    catch {
        return result;
    }
    const seenTargets = new Set();
    function walk(nodes) {
        if (!Array.isArray(nodes))
            return;
        for (const node of nodes) {
            if (!node || typeof node !== 'object')
                continue;
            const obj = node;
            const attrs = obj[':@'] || undefined;
            for (const [tag, children] of Object.entries(obj)) {
                if (tag === ':@' || tag === '#text' || tag === '#comment' || tag.startsWith('?')) {
                    continue;
                }
                const localTag = tag.includes(':') ? tag.split(':').pop() || tag : tag;
                if (localTag === 'svg') {
                    result.dimensions = parseDimensions(attrs, defaultViewport?.width, defaultViewport?.height);
                }
                if (attrs && attrs['@_data-action'] === 'back') {
                    result.hasBackAction = true;
                }
                if (localTag === 'a' && attrs) {
                    const rawHref = (typeof attrs['@_href'] === 'string' && attrs['@_href']) ||
                        (typeof attrs['@_xlink:href'] === 'string' && attrs['@_xlink:href']) ||
                        '';
                    if (rawHref) {
                        const { resolvedPath, ignored, error } = resolveSvgHref(currentFileRelPath, rawHref);
                        if (!ignored) {
                            const label = extractInnerText(children) || resolvedPath || rawHref;
                            let broken = Boolean(error);
                            let brokenReason = error;
                            if (!broken && resolvedPath && existingFiles && !existingFiles.has(resolvedPath)) {
                                broken = true;
                                brokenReason = '目标文件尚未创建';
                            }
                            const dedupKey = `${rawHref}::${resolvedPath ?? ''}`;
                            if (!seenTargets.has(dedupKey)) {
                                seenTargets.add(dedupKey);
                                result.links.push({
                                    rawHref,
                                    resolvedPath,
                                    label,
                                    kind: 'href',
                                    broken,
                                    brokenReason
                                });
                            }
                        }
                    }
                }
                walk(children);
            }
        }
    }
    walk(parsed);
    return result;
}
