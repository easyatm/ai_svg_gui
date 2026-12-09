import { XMLValidator, XMLParser } from 'fast-xml-parser';
const rootCheckParser = new XMLParser({
    ignoreAttributes: false,
    preserveOrder: true,
    commentPropName: '#comment',
    trimValues: false
});
/**
 * 格式化错误行附近的源码片段，辅助 AI 定位 XML 语法错误
 */
function buildLineSnippet(content, line) {
    const lines = content.split(/\r?\n/);
    const start = Math.max(0, line - 3);
    const end = Math.min(lines.length, line + 2);
    return lines
        .slice(start, end)
        .map((text, idx) => {
        const ln = start + idx + 1;
        const prefix = ln === line ? '>>> ' : '    ';
        return `${prefix}${ln}: ${text}`;
    })
        .join('\n');
}
/**
 * 强制校验 SVG 内容是否为合法 XML 且根节点必须为 <svg>
 */
export function validateSvgXml(content) {
    if (typeof content !== 'string' || !content.trim()) {
        return {
            valid: false,
            line: 1,
            col: 1,
            error: 'SVG 内容不能为空'
        };
    }
    const validation = XMLValidator.validate(content, {
        allowBooleanAttributes: false
    });
    if (validation !== true) {
        const { line, col, msg } = validation.err;
        const snippet = buildLineSnippet(content, line);
        return {
            valid: false,
            line,
            col,
            error: `XML 语法错误 (第 ${line} 行, 第 ${col} 列): ${msg}\n${snippet}`
        };
    }
    let parsed;
    try {
        parsed = rootCheckParser.parse(content);
    }
    catch (err) {
        return {
            valid: false,
            line: 1,
            col: 1,
            error: `XML 解析失败: ${err instanceof Error ? err.message : String(err)}`
        };
    }
    // 过滤掉 XML 声明 (?xml) 与注释 (#comment)
    const rootElements = parsed.filter((node) => {
        const keys = Object.keys(node).filter((k) => k !== ':@' && k !== '#comment' && !k.startsWith('?'));
        return keys.length > 0;
    });
    if (rootElements.length === 0) {
        return {
            valid: false,
            line: 1,
            col: 1,
            error: 'XML 文档缺少根元素，根节点必须为 <svg>'
        };
    }
    if (rootElements.length > 1) {
        return {
            valid: false,
            line: 1,
            col: 1,
            error: 'XML 文档存在多个根元素，必须仅包含唯一的 <svg> 根节点'
        };
    }
    const rootNode = rootElements[0];
    const rootTag = Object.keys(rootNode).find((k) => k !== ':@' && k !== '#comment' && !k.startsWith('?')) || '';
    const normalizedRootTag = rootTag.includes(':') ? rootTag.split(':').pop() || rootTag : rootTag;
    if (normalizedRootTag !== 'svg') {
        return {
            valid: false,
            line: 1,
            col: 1,
            rootTag,
            error: `根节点必须为 <svg>，当前根节点为 <${rootTag}>`
        };
    }
    const hasScript = /<\s*script[\s>]/i.test(content);
    return {
        valid: true,
        rootTag: normalizedRootTag,
        hasScript
    };
}
