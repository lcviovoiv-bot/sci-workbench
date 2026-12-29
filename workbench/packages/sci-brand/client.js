/**
 * Client-side branding plugin for SciWorkbench.
 * Replaces the official sidebar brand mark/wordmark, hero emblem, and hero headline,
 * and updates `document.title` with proper cleanup on unload.
 */
window.__ModuleLoader__.load({
  id: '@sci-workbench/dsh-brand',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'sciBrand'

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

    return {
      name: 'sci-brand',
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, {
          zh: {
            title: 'SciWorkbench · 科研智能工作台',
            heroHeadline: '科研智能工作台',
          },
          en: {
            title: 'SciWorkbench · Research Studio',
            heroHeadline: 'SciWorkbench Research Studio',
          },
        }))

        const t = ctx.locale.bind(NS)

        function SciHeroHeadline() {
          return h('span', {
            style: {
              letterSpacing: '-0.015em',
            },
          }, t('heroHeadline'))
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
          }, SciHeroHeadline))
      },
    }
  },
})
