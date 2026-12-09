import DOMPurify from 'dompurify';

/**
 * 对 SVG 源码进行严格 XSS 安全清洗：
 * - 禁用 <script>、<foreignObject> 与所有 on* 内联事件属性
 * - 保留 <style> 标签、<a href> / xlink:href 跳转链接以及 data-action 属性
 */
export function sanitizeSvg(rawSvg: string): string {
  if (!rawSvg || !rawSvg.trim()) return '';

  return DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: [
      'style',
      'a',
      'use',
      'defs',
      'linearGradient',
      'radialGradient',
      'stop',
      'pattern',
      'marker',
      'clipPath',
      'mask',
      'filter',
      'feGaussianBlur',
      'feDropShadow',
      'feOffset',
      'feBlend',
      'feColorMatrix',
      'tspan'
    ],
    ADD_ATTR: [
      'href',
      'xlink:href',
      'data-action',
      'data-nav',
      'viewBox',
      'preserveAspectRatio',
      'marker-end',
      'marker-start',
      'stroke-dasharray',
      'stroke-linecap',
      'stroke-linejoin',
      'fill-opacity',
      'stroke-opacity',
      'text-anchor',
      'dominant-baseline',
      'cursor',
      'transform',
      'patternUnits',
      'gradientUnits',
      'offset',
      'stop-color',
      'stop-opacity',
      'refX',
      'refY',
      'markerWidth',
      'markerHeight',
      'orient',
      'class',
      'id'
    ],
    FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed'],
    FORBID_ATTR: [
      'onload',
      'onclick',
      'onerror',
      'onmouseover',
      'onmouseenter',
      'onmouseleave',
      'onmousedown',
      'onmouseup',
      'onfocus',
      'onblur'
    ]
  });
}

/**
 * 基于当前 SVG 相对路径，解析 <a href> 的端内规范目标路径
 */
export function resolveClientSvgHref(currentFileRelPath: string, rawHref: string): string | null {
  const trimmed = (rawHref || '').trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (
    trimmed.startsWith('#') ||
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('data:')
  ) {
    return null;
  }

  const clean = trimmed.split('#')[0].split('?')[0].replace(/\\/g, '/').trim();
  if (!clean) return null;

  if (clean.startsWith('/')) {
    return clean.replace(/^\/+/, '');
  }

  const dir = currentFileRelPath.includes('/')
    ? currentFileRelPath.slice(0, currentFileRelPath.lastIndexOf('/'))
    : '';
  const combined = dir ? `${dir}/${clean}` : clean;
  const stack: string[] = [];
  for (const part of combined.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (stack.length === 0) return null;
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}
