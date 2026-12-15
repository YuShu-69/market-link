/**
 * 协议页面（V4-T10）：用户协议 + 隐私政策。
 * 信息按《V4功能清单与分期》已确认：主体 夜楚阁网络科技 / 邮箱 1762216231@qq.com /
 * 域名 www.yechuge888.com / 生效日期 2027-01-30。
 * 页面可从注册页与页脚访问。
 */
import { Link } from 'react-router-dom';
import SiteFooter from '../../components/SiteFooter';

const ENTITY = '夜楚阁网络科技';
const EMAIL = '1762216231@qq.com';
const SITE = 'www.yechuge888.com';
const EFFECTIVE = '2027年1月30日';

function LegalLayout({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="legal-page">
      <div className="legal-card">
        <Link to="/" className="legal-back">← 返回首页</Link>
        <h1>{title}</h1>
        <div className="legal-meta">生效日期：{EFFECTIVE}　｜　运营主体：{ENTITY}</div>
        <div className="legal-body">{children}</div>
        <div className="legal-foot">
          <Link to="/legal/terms">用户协议</Link> · <Link to="/legal/privacy">隐私政策</Link>
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}

export function TermsPage() {
  return (
    <LegalLayout title="用户协议">
      <p>欢迎使用 MarketLink 汇脉（以下简称"本产品"）。本产品由 {ENTITY}（以下简称"我们"）运营，网站域名 {SITE}。请在注册或使用前仔细阅读本协议。</p>
      <h2>一、服务性质</h2>
      <p>本产品是<strong>金融市场关联关系的学习与情景推演沙盘</strong>，通过脑图展示板块间的关联网络与传导路径，供用户建立对市场联动机制的直观认知。<strong>本产品不构成任何投资建议、行情预测或荐股服务</strong>，所有联动结果基于专家经验规则与历史统计规律，不应作为投资决策依据。</p>
      <h2>二、账号注册与使用</h2>
      <p>1. 注册需提供用户名、邮箱与密码，邮箱用于找回密码（我们不验证邮箱真实性，请确保填写可访问的地址）。<br />
        2. 用户应妥善保管账号密码，因个人原因导致的账号泄露由用户自行承担。<br />
        3. 我们提供游客、注册用户、会员、管理员四档权限，具体功能差异以产品内说明为准。<br />
        4. 禁止利用本产品进行任何违法违规活动，或对服务器进行恶意攻击、刷取接口等行为。</p>
      <h2>三、会员与收费</h2>
      <p>1. 会员分为月度、季度、年度三档，具体价格以产品内公示为准（当前为月度 29.9 元 / 季度 59.9 元 / 年度 199 元），价格可能调整，调整后不影响已生效的会员权益。<br />
        2. 会员通过卡密兑换开通，兑换时长可叠加；会员到期后自动降级为注册用户。<br />
        3. 微信支付功能为预留接口，在线支付逐步开放中。</p>
      <h2>四、知识产权</h2>
      <p>本产品的界面设计、脑图数据、传导规则、文案等内容版权归 {ENTITY} 所有。未经许可不得复制、转载或用于商业用途。</p>
      <h2>五、免责声明</h2>
      <p>本产品按"现状"提供，我们不对数据的准确性、完整性或实时性作任何明示或暗示的保证。用户因使用本产品产生的任何投资行为及后果，由用户自行承担。</p>
      <h2>六、协议变更与联系</h2>
      <p>我们可能根据运营需要更新本协议，更新后将在站内公示。如有疑问，请联系：{EMAIL}。</p>
    </LegalLayout>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout title="隐私政策">
      <p>{ENTITY}（以下简称"我们"）重视您的隐私。本政策说明我们如何收集、使用和保护您的个人信息。本产品网站域名为 {SITE}。</p>
      <h2>一、我们收集的信息</h2>
      <p>1. 注册信息：用户名、邮箱（用于账号识别与找回密码）、经 bcrypt 哈希后的密码（我们<strong>不存储密码明文</strong>）。<br />
        2. 使用数据：您创建的场景、自定义节点/边、AI 分析记录、访问的页面路径与 IP 地址（用于限流与安全审计）。<br />
        3. 会员信息：会员等级、到期时间、卡密兑换记录。<br />
        4. 若您配置自有行情源 API Key，该 Key 将<strong>加密存储</strong>，且不会明文回传前端。</p>
      <h2>二、信息的使用</h2>
      <p>我们仅将收集的信息用于：提供与维护本产品服务、账号与权限管理、会员与卡密管理、安全风控（如登录失败锁定、AI 调用限流）、运营数据统计（PV/UV 等）。</p>
      <h2>三、数据隔离与安全</h2>
      <p>用户产生的自定义数据按账号（user_id）隔离，其他用户无法读写。我们采用 httpOnly Cookie 承载登录凭证、AES 加密存储敏感 Key、bcrypt 哈希密码等安全措施保护您的信息。</p>
      <h2>四、数据存储位置</h2>
      <p>您的数据存储于我们部署在<strong>海外（中国香港）服务器的数据库</strong>中。访问本产品即表示您知悉并同意上述存储位置。</p>
      <h2>五、信息共享</h2>
      <p>我们不会出售您的个人信息。除法律法规要求或为提供服务所必需（如使用您自行配置的第三方行情源），我们不会向第三方披露您的信息。</p>
      <h2>六、您的权利</h2>
      <p>您可在用户中心查看与修改个人资料、修改密码。如需删除账号或导出数据，请联系 {EMAIL}。</p>
      <h2>七、政策更新与联系</h2>
      <p>本政策可能随产品更新而调整，更新后将在站内公示，生效日期以页面标注为准（当前：{EFFECTIVE}）。如有疑问，请联系：{EMAIL}。</p>
    </LegalLayout>
  );
}
