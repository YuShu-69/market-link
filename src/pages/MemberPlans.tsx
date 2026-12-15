/**
 * 会员购买介绍页（V4 优化点4）：档位 / 权益 / 价格（后台可改）/ 支付预留。
 * 在线支付未接入时，引导用户加作者微信购买卡密 → 回用户中心兑换。
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import SiteFooter from '../components/SiteFooter';

interface Plan {
  key: string;
  label: string;
  days: number;
  price: number;
  unit: string;
}

interface PlansData {
  ok: boolean;
  plans: Plan[];
  benefits: string[];
  contactWechat: string;
  qrcode?: string;
  paymentNote: string;
}

export default function MemberPlans() {
  const [data, setData] = useState<PlansData | null>(null);
  const [selected, setSelected] = useState('quarter');

  useEffect(() => {
    fetch('/api/member/plans', { credentials: 'same-origin' })
      .then((r) => r.json()).then((d: PlansData) => { setData(d); if (d.plans?.length) setSelected(d.plans[1]?.key ?? d.plans[0].key); })
      .catch(() => setData(null));
  }, []);

  const plan = data?.plans.find((p) => p.key === selected);

  return (
    <div className="legal-page">
      <div className="legal-card plans-page">
        <Link to="/" className="legal-back">← 返回脑图</Link>
        <h1>开通会员</h1>
        <p className="plans-intro">会员享 AI 无限分析与自定义行情源，让市场推演更自由。</p>

        {!data ? (
          <div className="admin-loading">加载中…</div>
        ) : (
          <>
            <h2 className="plans-section-title">选择档位</h2>
            <div className="plan-cards">
              {data.plans.map((p) => (
                <button key={p.key} className={`plan-card ${selected === p.key ? 'selected' : ''}`} onClick={() => setSelected(p.key)}>
                  <div className="plan-name">{p.label}</div>
                  <div className="plan-price"><small>¥</small>{p.price}</div>
                  <div className="plan-unit">{p.unit} · {p.days} 天</div>
                  {p.key === 'year' && <span className="plan-badge">最划算</span>}
                </button>
              ))}
            </div>

            <h2 className="plans-section-title">会员权益</h2>
            <ul className="benefit-list">
              {data.benefits.map((b) => <li key={b}>✓ {b}</li>)}
            </ul>

            <div className="purchase-box">
              <h3>{plan?.label} · ¥{plan?.price} {plan?.unit}</h3>
              <p>{data.paymentNote}</p>
              <div className="wechat-contact-row">
                <div className="wechat-qrcode-box">
                  <img src={data.qrcode || '/wechat-qrcode.png'} alt="作者微信二维码" />
                  <span>扫码添加作者微信</span>
                </div>
                <div className="wechat-contact-info">
                  {data.contactWechat ? (
                    <>
                      <div className="wechat-box">
                        <span>作者微信：</span>
                        <code>{data.contactWechat}</code>
                        <button onClick={() => { navigator.clipboard?.writeText(data.contactWechat); }}>复制</button>
                      </div>
                      <p className="wechat-tip">扫码或复制微信号添加作者，购买卡密后到用户中心兑换，即刻开通会员。</p>
                    </>
                  ) : (
                    <div className="wechat-empty">联系微信暂未配置，请扫码添加或联系站点管理员。</div>
                  )}
                </div>
              </div>
              <div className="purchase-actions">
                <Link to="/me" className="plan-redeem-link">已有卡密？去兑换 →</Link>
              </div>
            </div>
            <div className="plans-foot">
              支付接口已预留，未来将支持在线支付。当前购买请加微信联系，获取卡密后在用户中心兑换。
            </div>
          </>
        )}
      </div>
      <SiteFooter />
    </div>
  );
}
