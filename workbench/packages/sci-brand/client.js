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

    function SciBrandMark(props) {
      const size = (props && typeof props.size === 'number') ? props.size : 24
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 32 32',
          fill: 'none',
          xmlns: 'http://www.w3.org/2000/svg',
          'aria-hidden': true,
          style: { display: 'block', flexShrink: 0 },
        },
        h('defs', null,
          h('linearGradient', { id: 'sciBrandGrad', x1: '4', y1: '3', x2: '28', y2: '29', gradientUnits: 'userSpaceOnUse' },
            h('stop', { offset: '0%', stopColor: '#22d3ee' }),
            h('stop', { offset: '100%', stopColor: '#6366f1' }),
          ),
        ),
        h('rect', { x: '2', y: '2', width: '28', height: '28', rx: '8', fill: 'url(#sciBrandGrad)', fillOpacity: '0.16', stroke: 'url(#sciBrandGrad)', strokeWidth: '1.6' }),
        h('path', {
          d: 'M13 8.5h6M14.2 8.5v5.2L9.4 21.8A1.8 1.8 0 0 0 11 24.5h10a1.8 1.8 0 0 0 1.6-2.7l-4.8-8.1V8.5',
          stroke: 'url(#sciBrandGrad)',
          strokeWidth: '1.8',
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M11.6 19.6c1.5-1.1 2.9-.9 4.4 0s2.9 1.1 4.4 0',
          stroke: '#22d3ee',
          strokeWidth: '1.5',
          strokeLinecap: 'round',
        }),
        h('circle', { cx: '14.2', cy: '17.4', r: '0.9', fill: '#a5b4fc' }),
        h('circle', { cx: '17.9', cy: '21.3', r: '1.0', fill: '#67e8f9' }),
      )
    }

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
