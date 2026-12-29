/**
 * Client-side branding, zero-config starter cards, and gateway login/top-up/BYOK modal
 * for SciWorkbench.
 */
window.__ModuleLoader__.load({
  id: '@sci-workbench/dsh-brand',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback } = React
    const NS = 'sciBrand'

    const FALLBACK_STARTERS = [
      {
        id: 'nature-volcano-plot',
        titleZh: 'Nature 风格火山图',
        titleEn: 'Nature-Style Volcano Plot',
        descriptionZh: '一键加载差异表达示例表并绘制可复现出版级 SVG + Python 源码',
        descriptionEn: 'Load DEG sample table and render publication-grade SVG + Python code',
        recommendedPrompt: '请先调用 sci_starter_prepare(template_id="nature-volcano-plot") 准备示例数据，再用 sci_plot 绘制 Nature 风格火山图并给出显著上下调基因统计。',
      },
      {
        id: 'bio-fasta-qc',
        titleZh: 'FASTA 序列质控与翻译',
        titleEn: 'FASTA QC & Translation',
        descriptionZh: '统计 GC 含量、N50 长度并执行多序列蛋白翻译与反向互补',
        descriptionEn: 'Compute GC%, N50 length, protein translation, and reverse complement',
        recommendedPrompt: '请先调用 sci_starter_prepare(template_id="bio-fasta-qc") 准备示例序列，再调用 Biopython Tier A 工具计算 FASTA 质控统计并翻译编码序列。',
      },
      {
        id: 'chem-lipinski-screen',
        titleZh: '化合物 Lipinski 类药筛选',
        titleEn: 'Lipinski Drug-Likeness Screen',
        descriptionZh: '批量解析候选分子 SMILES、计算理化性质并筛选符合五规则的先导物',
        descriptionEn: 'Parse candidate SMILES, compute descriptors, and filter by Lipinski rules',
        recommendedPrompt: '请先调用 sci_starter_prepare(template_id="chem-lipinski-screen") 准备候选分子，再使用 RDKit Tier A 工具执行 Lipinski 类药筛选并汇总通过清单。',
      },
      {
        id: 'sc-expression-qc',
        titleZh: '单细胞表达矩阵质控',
        titleEn: 'Single-Cell Expression QC',
        descriptionZh: '过滤高线粒体比例细胞并筛选高变基因（HVG），输出清洗后矩阵',
        descriptionEn: 'Filter high-MT% cells and select highly variable genes (HVG)',
        recommendedPrompt: '请先调用 sci_starter_prepare(template_id="sc-expression-qc") 准备单细胞示例矩阵，再用 Scanpy Tier A 工具完成线粒体比例质控与 HVG 筛选。',
      },
    ]

    function EmptyMark() {
      return null
    }

    function SciBrandName() {
      return h(
        'span',
        {
          style: {
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            lineHeight: 1,
            fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          },
        },
        h('span', {
          style: {
            fontSize: '14px',
            fontWeight: 700,
            letterSpacing: '-0.02em',
            color: 'currentColor',
          },
        }, 'SciWorkbench'),
        h('span', {
          style: {
            fontSize: '10px',
            fontWeight: 600,
            letterSpacing: '0.04em',
            padding: '2px 5px',
            borderRadius: '4px',
            color: '#67e8f9',
            backgroundColor: 'rgba(34, 211, 238, 0.14)',
            border: '1px solid rgba(34, 211, 238, 0.28)',
          },
        }, 'LAB'),
      )
    }

    function fillComposerInput(promptText) {
      if (typeof document === 'undefined') return false
      const textarea = document.querySelector('textarea:not([disabled]):not([readonly])')
      if (textarea) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set
        if (setter) setter.call(textarea, promptText)
        else textarea.value = promptText
        textarea.dispatchEvent(new Event('input', { bubbles: true }))
        textarea.focus()
        return true
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(promptText).catch(() => {})
      }
      return false
    }

    function GatewayModal({ open, onClose, initialTab, status, onUpdated, isZh }) {
      const [tab, setTab] = useState(initialTab || 'gateway')
      const [gatewayUrl, setGatewayUrl] = useState(status?.gatewayUrl || '')
      const [account, setAccount] = useState('')
      const [loginCode, setLoginCode] = useState('')
      const [redemptionKey, setRedemptionKey] = useState('')
      const [byokUrl, setByokUrl] = useState(status?.baseUrl || '')
      const [byokKey, setByokKey] = useState('')
      const [modelId, setModelId] = useState(status?.modelId || 'deepseek-chat')
      const [busy, setBusy] = useState(false)
      const [feedback, setFeedback] = useState(null)

      useEffect(() => {
        if (open) {
          setTab(initialTab || 'byok')
          if (status?.gatewayUrl) setGatewayUrl(status.gatewayUrl)
          if (status?.baseUrl) setByokUrl(status.baseUrl)
          if (status?.modelId) setModelId(status.modelId)
          setFeedback(null)
        }
      }, [open, initialTab, status?.configured, status?.gatewayUrl, status?.baseUrl, status?.modelId])

      if (!open) return null

      const postJson = async (path, payload) => {
        setBusy(true)
        setFeedback(null)
        try {
          const res = await fetch(path, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Sci-Workbench-UI': '1',
            },
            body: JSON.stringify(payload),
          })
          const data = await res.json().catch(() => ({ ok: false, message: `HTTP ${res.status}` }))
          setFeedback({ ok: Boolean(data.ok), text: data.message || (data.ok ? 'OK' : 'Error') })
          if (data.ok && typeof onUpdated === 'function') {
            onUpdated()
          }
        } catch (err) {
          setFeedback({ ok: false, text: err?.message || 'Network error' })
        } finally {
          setBusy(false)
        }
      }

      const inputStyle = {
        width: '100%',
        boxSizing: 'border-box',
        padding: '8px 10px',
        borderRadius: '8px',
        border: '1px solid rgba(148, 163, 184, 0.35)',
        background: 'rgba(15, 23, 42, 0.6)',
        color: '#f8fafc',
        fontSize: '13px',
        marginTop: '4px',
      }
      const labelStyle = {
        display: 'block',
        fontSize: '12px',
        color: '#cbd5e1',
        marginBottom: '10px',
        textAlign: 'left',
      }
      const tabBtnStyle = (active) => ({
        flex: 1,
        padding: '7px 8px',
        borderRadius: '8px',
        border: 'none',
        cursor: 'pointer',
        fontSize: '12px',
        fontWeight: 600,
        background: active ? 'rgba(34, 211, 238, 0.2)' : 'transparent',
        color: active ? '#67e8f9' : '#94a3b8',
      })

      return h(
        'div',
        {
          role: 'dialog',
          'aria-modal': 'true',
          style: {
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(2, 6, 23, 0.68)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          },
          onClick: (e) => { if (e.target === e.currentTarget) onClose() },
        },
        h(
          'div',
          {
            style: {
              width: '100%',
              maxWidth: '440px',
              borderRadius: '14px',
              padding: '18px 20px',
              background: '#0f172a',
              border: '1px solid rgba(148, 163, 184, 0.25)',
              color: '#f8fafc',
              boxShadow: '0 20px 50px rgba(0,0,0,0.45)',
              fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
            },
          },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' } },
            h('strong', { style: { fontSize: '15px' } }, isZh ? 'SciWorkbench 模型接口配置（BYOK）' : 'SciWorkbench Model Provider (BYOK)'),
            h('button', {
              type: 'button',
              onClick: onClose,
              style: { background: 'transparent', border: 'none', color: '#94a3b8', fontSize: '18px', cursor: 'pointer' },
            }, '×'),
          ),
          h('div', { style: { display: 'flex', gap: '4px', padding: '4px', borderRadius: '10px', background: 'rgba(30, 41, 59, 0.7)', marginBottom: '14px' } },
            h('button', { type: 'button', style: tabBtnStyle(tab === 'byok'), onClick: () => setTab('byok') }, isZh ? '自有 Key (BYOK)' : 'BYOK Provider'),
            h('button', { type: 'button', style: tabBtnStyle(tab === 'gateway'), onClick: () => setTab('gateway') }, isZh ? '课题组自建网关' : 'Lab Gateway'),
          ),
          tab === 'gateway' && h('div', null,
            h('label', { style: labelStyle }, isZh ? '认证网关地址 (HTTPS)' : 'Gateway URL (HTTPS)',
              h('input', { style: inputStyle, value: gatewayUrl, placeholder: isZh ? '输入课题组网关 HTTPS 地址' : 'Enter HTTPS gateway address', onChange: (e) => setGatewayUrl(e.target.value) })),
            h('label', { style: labelStyle }, isZh ? '手机号或邮箱' : 'Phone or Email',
              h('input', { style: inputStyle, value: account, placeholder: 'researcher@lab.edu.cn', onChange: (e) => setAccount(e.target.value) })),
            h('label', { style: labelStyle }, isZh ? '登录验证码 / 邀请码' : 'Login / Invite Code',
              h('input', { style: inputStyle, value: loginCode, placeholder: isZh ? '6 位验证码或课题组邀请码' : 'Verification or invite code', onChange: (e) => setLoginCode(e.target.value) })),
            h('button', {
              type: 'button',
              disabled: busy,
              onClick: () => postJson('/sci-gateway/configure', { mode: 'gateway', gateway_url: gatewayUrl, account, login_code: loginCode }),
              style: { width: '100%', padding: '9px', borderRadius: '8px', border: 'none', background: '#0891b2', color: '#fff', fontWeight: 600, cursor: 'pointer', marginTop: '4px' },
            }, busy ? (isZh ? '正在登录...' : 'Signing in...') : (isZh ? '登录并自动配置令牌' : 'Sign In & Auto-Configure')),
          ),
          tab === 'redeem' && h('div', null,
            status?.configured && h('div', { style: { fontSize: '12px', color: '#94a3b8', marginBottom: '10px', textAlign: 'left' } },
              `${isZh ? '当前令牌' : 'Current key'}: ${status.maskedKey || '-'}`,
              typeof status.balanceCny === 'number' ? ` · ¥${status.balanceCny.toFixed(2)}` : '',
            ),
            h('label', { style: labelStyle }, isZh ? '算力兑换码（卡密）' : 'Prepaid Redemption Code',
              h('input', { style: inputStyle, value: redemptionKey, placeholder: 'SCI-XXXX-XXXX', onChange: (e) => setRedemptionKey(e.target.value) })),
            h('button', {
              type: 'button',
              disabled: busy,
              onClick: () => postJson('/sci-gateway/redeem', { redemption_key: redemptionKey }),
              style: { width: '100%', padding: '9px', borderRadius: '8px', border: 'none', background: '#0891b2', color: '#fff', fontWeight: 600, cursor: 'pointer', marginTop: '4px' },
            }, busy ? (isZh ? '正在核销...' : 'Redeeming...') : (isZh ? '立即兑换充值' : 'Redeem Top-Up Code')),
          ),
          tab === 'byok' && h('div', null,
            h('label', { style: labelStyle }, isZh ? 'OpenAI 兼容 Base URL' : 'OpenAI-Compatible Base URL',
              h('input', { style: inputStyle, value: byokUrl, placeholder: isZh ? '输入 OpenAI 兼容 HTTPS 接口地址（如 DeepSeek / OpenAI）' : 'Enter OpenAI-compatible HTTPS base URL', onChange: (e) => setByokUrl(e.target.value) })),
            h('label', { style: labelStyle }, isZh ? '默认模型 ID' : 'Default Model ID',
              h('input', { style: inputStyle, value: modelId, placeholder: 'deepseek-chat', onChange: (e) => setModelId(e.target.value) })),
            h('label', { style: labelStyle }, 'API Key',
              h('input', { type: 'password', style: inputStyle, value: byokKey, placeholder: 'sk-...', onChange: (e) => setByokKey(e.target.value) })),
            h('button', {
              type: 'button',
              disabled: busy,
              onClick: () => postJson('/sci-gateway/configure', { mode: 'byok', base_url: byokUrl, api_key: byokKey, model_id: modelId }),
              style: { width: '100%', padding: '9px', borderRadius: '8px', border: 'none', background: '#0891b2', color: '#fff', fontWeight: 600, cursor: 'pointer', marginTop: '4px' },
            }, busy ? (isZh ? '正在同步至 DSH...' : 'Syncing to DSH...') : (isZh ? '保存并同步到工作台模型' : 'Save & Sync to DSH Provider')),
          ),
          feedback && h('div', {
            style: {
              marginTop: '12px',
              padding: '8px 10px',
              borderRadius: '8px',
              fontSize: '12px',
              textAlign: 'left',
              background: feedback.ok ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.16)',
              color: feedback.ok ? '#6ee7b7' : '#fca5a5',
              border: `1px solid ${feedback.ok ? 'rgba(16,185,129,0.35)' : 'rgba(239,68,68,0.35)'}`,
            },
          }, feedback.text),
        ),
      )
    }

    return {
      name: 'sci-brand',
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, {
          zh: {
            title: 'SciWorkbench · 科研智能工作台',
            heroHeadline: '科研智能工作台',
            unconfiguredBanner: '尚未配置模型接口 · 点击填写 OpenAI 兼容 Base URL 与自有 API Key（自动同步 DSH）',
            configureBtn: '配置模型 Key',
            connectedBtn: '模型已就绪',
            filledToast: '已将模板提示词填入输入框，按回车即可运行',
            copiedToast: '已复制模板提示词，请粘贴到输入框发送',
          },
          en: {
            title: 'SciWorkbench · Research Studio',
            heroHeadline: 'SciWorkbench Research Studio',
            unconfiguredBanner: 'Model provider not configured · Click to enter your OpenAI-compatible Base URL & API Key',
            configureBtn: 'Configure API Key',
            connectedBtn: 'Model Ready',
            filledToast: 'Starter prompt inserted into the composer — press Enter to run',
            copiedToast: 'Starter prompt copied to clipboard — paste to run',
          },
        }))

        const t = ctx.locale.bind(NS)

        function SciHeroHub() {
          const [starters, setStarters] = useState(FALLBACK_STARTERS)
          const [gwStatus, setGwStatus] = useState(null)
          const [modalOpen, setModalOpen] = useState(false)
          const [modalTab, setModalTab] = useState('gateway')
          const [toast, setToast] = useState('')
          const headline = t('heroHeadline')
          const isZh = headline === '科研智能工作台'

          const refreshGateway = useCallback(() => {
            if (typeof fetch !== 'function') return
            fetch('/sci-gateway/status')
              .then(r => (r.ok ? r.json() : null))
              .then(data => { if (data) setGwStatus(data) })
              .catch(() => {})
          }, [])

          useEffect(() => {
            if (typeof fetch === 'function') {
              fetch('/sci-market/starters.json')
                .then(r => (r.ok ? r.json() : null))
                .then(data => {
                  if (data && Array.isArray(data.templates) && data.templates.length > 0) {
                    setStarters(data.templates)
                  }
                })
                .catch(() => {})
            }
            refreshGateway()
          }, [refreshGateway])

          // Auto-open BYOK setup modal when user presses Enter to send while unconfigured.
          useEffect(() => {
            if (typeof document === 'undefined' || !gwStatus || gwStatus.configured) return
            const onKeyDown = (e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target && e.target.tagName === 'TEXTAREA') {
                if (String(e.target.value || '').trim().length > 0) {
                  e.preventDefault()
                  e.stopPropagation()
                  setModalTab('byok')
                  setModalOpen(true)
                }
              }
            }
            document.addEventListener('keydown', onKeyDown, true)
            return () => document.removeEventListener('keydown', onKeyDown, true)
          }, [gwStatus])

          const handleCardClick = (tpl) => {
            const filled = fillComposerInput(tpl.recommendedPrompt || '')
            setToast(filled ? t('filledToast') : t('copiedToast'))
            setTimeout(() => setToast(''), 3000)
          }

          return h(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                maxWidth: '680px',
                margin: '0 auto',
                fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
              },
            },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' } },
              h('span', { style: { letterSpacing: '-0.015em' } }, headline),
              h('button', {
                type: 'button',
                onClick: () => { setModalTab('byok'); setModalOpen(true) },
                style: {
                  fontSize: '12px',
                  fontWeight: 600,
                  padding: '4px 10px',
                  borderRadius: '999px',
                  cursor: 'pointer',
                  border: `1px solid ${gwStatus?.configured ? 'rgba(16,185,129,0.4)' : 'rgba(34,211,238,0.45)'}`,
                  background: gwStatus?.configured ? 'rgba(16,185,129,0.14)' : 'rgba(34,211,238,0.14)',
                  color: gwStatus?.configured ? '#34d399' : '#67e8f9',
                },
              }, gwStatus?.configured
                ? `${t('connectedBtn')}${gwStatus.maskedKey ? ` (${gwStatus.maskedKey})` : ''}`
                : t('configureBtn')),
            ),
            gwStatus && !gwStatus.configured && h('div', {
              onClick: () => { setModalTab('gateway'); setModalOpen(true) },
              style: {
                fontSize: '12px',
                padding: '6px 12px',
                borderRadius: '8px',
                cursor: 'pointer',
                background: 'rgba(245, 158, 11, 0.14)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#fcd34d',
              },
            }, t('unconfiguredBanner')),
            h('div', {
              style: {
                width: '100%',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: '10px',
                marginTop: '4px',
              },
            }, starters.slice(0, 4).map((tpl) => h(
              'button',
              {
                key: tpl.id,
                type: 'button',
                onClick: () => handleCardClick(tpl),
                style: {
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  background: 'rgba(148, 163, 184, 0.08)',
                  border: '1px solid rgba(148, 163, 184, 0.22)',
                  color: 'inherit',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                },
              },
              h('span', { style: { fontSize: '13px', fontWeight: 600 } }, isZh ? (tpl.titleZh || tpl.titleEn) : (tpl.titleEn || tpl.titleZh)),
              h('span', { style: { fontSize: '11.5px', opacity: 0.78, lineHeight: 1.4 } }, isZh ? (tpl.descriptionZh || tpl.descriptionEn) : (tpl.descriptionEn || tpl.descriptionZh)),
            ))),
            toast && h('div', { style: { fontSize: '12px', color: '#67e8f9' } }, toast),
            h(GatewayModal, {
              open: modalOpen,
              onClose: () => setModalOpen(false),
              initialTab: modalTab,
              status: gwStatus,
              onUpdated: refreshGateway,
              isZh,
            }),
          )
        }

        ctx.effect(() => {
          if (typeof document === 'undefined') return undefined
          const prevTitle = document.title
          const applyTitle = () => {
            document.title = t('title')
          }
          applyTitle()
          return () => {
            document.title = prevTitle
          }
        })

        // Logo removed: occupy the mark slots with an empty component so neither
        // the SciWorkbench emblem nor the upstream default logo is rendered.
        ctx.slots.inject('sidebar.brand.mark', () =>
          ctx.slots.inject('sidebar.brand.name', function* () {
            yield ctx.slots.register({ name: 'sidebar.brand.mark' }, EmptyMark)
            yield ctx.slots.register({ name: 'sidebar.brand.name' }, SciBrandName)
          }))

        ctx.slots.inject('conversation.hero.brand.mark', () =>
          ctx.slots.register({ name: 'conversation.hero.brand.mark' }, EmptyMark))

        ctx.slots.inject('conversation.hero.headline', () =>
          ctx.slots.register({
            name: 'conversation.hero.headline',
            id: 'sci-workbench-headline',
          }, SciHeroHub))
      },
    }
  },
})
