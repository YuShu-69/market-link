/**
 * AI 输入面板：文本/URL 输入 + 分析按钮 + 加载态 + OCR 占位。
 * 浮在画布左下角，2D/3D 通用。
 */
import { useAIStore } from '../store/aiStore';

export default function AIInputPanel() {
  const inputOpen = useAIStore((s) => s.inputOpen);
  const setInputOpen = useAIStore((s) => s.setInputOpen);
  const inputType = useAIStore((s) => s.inputType);
  const setInputType = useAIStore((s) => s.setInputType);
  const inputText = useAIStore((s) => s.inputText);
  const setInputText = useAIStore((s) => s.setInputText);
  const loading = useAIStore((s) => s.loading);
  const error = useAIStore((s) => s.error);
  const errorCode = useAIStore((s) => s.errorCode);
  const runAnalyze = useAIStore((s) => s.runAnalyze);

  if (!inputOpen) {
    return (
      <button className="ai-launcher" onClick={() => setInputOpen(true)} title="AI 读新闻，自动映射板块">
        <span className="ai-launcher-icon">✦</span>
        <span>AI 读新闻</span>
      </button>
    );
  }

  return (
    <div className="ai-input-panel">
      <div className="ai-input-head">
        <span className="ai-input-title">✦ AI 读新闻 · 自动映射板块</span>
        <button className="icon-btn" onClick={() => setInputOpen(false)} title="收起">✕</button>
      </div>
      <div className="ai-input-tabs">
        <button className={inputType === 'text' ? 'active' : ''} onClick={() => setInputType('text')}>📰 粘贴文本</button>
        <button className={inputType === 'url' ? 'active' : ''} onClick={() => setInputType('url')}>🔗 新闻链接</button>
        <button className="disabled" title="图片 OCR 将在 V2.1 开放">🖼 图片（V2.1）</button>
      </div>
      <textarea
        className="ai-input-text"
        value={inputText}
        onChange={(e) => setInputText(e.target.value)}
        placeholder={inputType === 'text' ? '粘贴一条财经新闻，例如：美联储宣布加息25个基点…' : '输入新闻 URL，例如 https://…'}
        rows={3}
        disabled={loading}
      />
      {error && (
        <div className="ai-error">
          ⚠ {error}
          {errorCode === 'QUOTA_EXCEEDED' && (
            <a className="ai-upgrade-link" href="/member-plans">购买会员，解锁无限分析 →</a>
          )}
        </div>
      )}
      <div className="ai-input-actions">
        <span className="ai-input-hint">结果可逐条修正后再应用到脑图</span>
        <button className="ai-analyze-btn" onClick={runAnalyze} disabled={loading || !inputText.trim()}>
          {loading ? <><span className="spin">⏳</span> 分析中…</> : '✦ 开始分析'}
        </button>
      </div>
    </div>
  );
}
