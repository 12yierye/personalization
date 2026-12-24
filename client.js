/**
 * Browser half of the DSH Personalization plugin.
 *
 * Owns one settings page (`settings.section` id `personalization`) plus the
 * live appearance layer it drives:
 *
 * - an optional page-wide image backdrop painted by
 *   `body[data-dsp-enabled]::before`, behind every app surface;
 * - per-component fill colors and opacity, composed as `color-mix()` theme
 *   token overrides stacked over the active theme. An auto color references
 *   the shipped static palette tokens, so light/dark switching needs no
 *   re-apply; a custom color applies in both schemes;
 * - generated CSS-hook rules for host surfaces that read a local custom
 *   property instead of a theme token (for example the changed-files card
 *   header), written into a second plugin-owned style element.
 *
 * Choices persist in `localStorage` (device-local by design) and the stored
 * JSON is sanitized on every read.
 */

window.__ModuleLoader__.load({
  id: 'dsh-personalization',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const h = React.createElement
    /** ReactDOM is a baseline external; the color panel portals with it when present. */
    let ReactDOM = null
    try {
      ReactDOM = require('react-dom')
    } catch (error) {
      ReactDOM = null
    }
    /**
     * Render an overlay at the document root so no host dialog transform,
     * clip-path, or scroll container can shift or clip it; hosts without
     * ReactDOM fall back to inline rendering.
     * @param element - overlay tree.
     * @returns the rendered overlay.
     */
    const renderOverlay = ReactDOM !== null && typeof ReactDOM.createPortal === 'function'
      ? element => ReactDOM.createPortal(element, document.body)
      : element => element
    /** Package id; also the theme override layer identity. */
    const PLUGIN_ID = 'dsh-personalization'
    /** Package version announced to the other DSH suite plugins. */
    const PLUGIN_VERSION = '1.1.0'
    /** Local-storage key holding the serialized preference. */
    const STORAGE_KEY = 'dsh-personalization.v2'
    /** Legacy preference key, read once for migration. */
    const LEGACY_STORAGE_KEY = 'dsh-personalization.v1'
    /** Local-storage key holding only the background image payload (kept apart so slider edits stay small). */
    const IMAGE_KEY = 'dsh-personalization.image.v1'
    /** Client locale namespace owned by this plugin. */
    const LOCALE_NS = 'dsh.personalization'
    /** Settings section id (also the nav icon slot key). */
    const SECTION_ID = 'personalization'
    /** Largest accepted stored image payload, in characters (localStorage is UTF-16 counted). */
    const MAX_IMAGE_CHARS = 2400000

    /** Background sources offered by the page. */
    const BACKGROUND_KINDS = Object.freeze(['none', 'image'])
    /** Locale keys for the background kind labels. */
    const KIND_LABEL_KEYS = Object.freeze({ none: 'kindNone', image: 'kindImage' })

    /**
     * Every adjustable surface: a labeled component owning one or more theme
     * tokens (or stylesheet hooks for surfaces with no token). `light`/`dark`
     * are the colors the shipped theme applies to those targets; the settings
     * page replaces them per component and scales their opacity.
     * `colorLocked` surfaces (the mask) only expose opacity; `rules` entries
     * name host stylesheet selectors whose local properties are generated
     * into the dynamic style element.
     */
    const COMPONENTS = Object.freeze([
      {
        key: 'frame',
        group: 'layout',
        label: 'compFrame',
        desc: 'compFrameDesc',
        tokens: [{ token: '--dsw-alias-bg-base', light: 'var(--dsw-static-neutral-bluish-00)', dark: 'var(--dsw-static-neutral-bluish-950)' }],
      },
      {
        key: 'sidebar',
        group: 'layout',
        label: 'compSidebar',
        desc: 'compSidebarDesc',
        tokens: [{ token: '--dsw-specific-sidebar-fill', light: 'var(--dsw-static-neutral-bluish-50)', dark: 'var(--dsw-static-neutral-bluish-900)' }],
      },
      {
        key: 'selectedItem',
        group: 'layout',
        label: 'compSelectedItem',
        desc: 'compSelectedItemDesc',
        tokens: [{ token: '--dsw-specific-sidebar-nav-item-active', light: 'var(--dsw-static-neutral-bluish-100)', dark: 'var(--dsw-static-neutral-bluish-750)' }],
      },
      {
        key: 'hoverHighlight',
        group: 'layout',
        label: 'compHover',
        desc: 'compHoverDesc',
        tokens: [
          { token: '--dsw-alias-interactive-bg-hover', light: '#2631480f', dark: '#ffffff14' },
          { token: '--dsw-alias-interactive-bg-active', light: '#2631481a', dark: '#ffffff24' },
        ],
      },
      {
        key: 'panels',
        group: 'surfaces',
        label: 'compPanels',
        desc: 'compPanelsDesc',
        tokens: [{ token: '--dsw-alias-bg-layer-1', light: 'var(--dsw-static-neutral-bluish-00)', dark: 'var(--dsw-static-neutral-bluish-875)' }],
      },
      {
        key: 'dialogs',
        group: 'surfaces',
        label: 'compDialogs',
        desc: 'compDialogsDesc',
        tokens: [{ token: '--dsw-alias-bg-layer-2', light: 'var(--dsw-static-neutral-bluish-00)', dark: 'var(--dsw-static-neutral-bluish-850)' }],
      },
      {
        key: 'nested',
        group: 'surfaces',
        label: 'compNested',
        desc: 'compNestedDesc',
        tokens: [{ token: '--dsw-alias-bg-layer-3', light: 'var(--dsw-static-neutral-bluish-00)', dark: 'var(--dsw-static-neutral-bluish-800)' }],
      },
      {
        key: 'grouped',
        group: 'surfaces',
        label: 'compGrouped',
        desc: 'compGroupedDesc',
        tokens: [{ token: '--dsw-alias-bg-module-platform', light: 'var(--dsw-static-neutral-bluish-60)', dark: 'var(--dsw-static-neutral-bluish-800)' }],
      },
      {
        key: 'settingsCard',
        group: 'surfaces',
        label: 'compSettingsCard',
        desc: 'compSettingsCardDesc',
        tokens: [{ token: '--dsw-alias-settings-card-fill', light: 'var(--dsw-static-neutral-bluish-00)', dark: 'var(--dsw-static-neutral-bluish-850)' }],
      },
      {
        key: 'rightSidebar',
        group: 'surfaces',
        label: 'compRightSidebar',
        desc: 'compRightSidebarDesc',
        base: { light: 'var(--dsw-static-neutral-bluish-00)', dark: 'var(--dsw-static-neutral-bluish-950)' },
        rules: [{
          selector: [
            '._tabHost_3oazc_164:not(._float_3oazc_158)',
            '._emptyTabHost_3oazc_145',
            '._4EiRdG_navigator',
            '.bZwPEG_root',
            '.bZwPEG_frame',
            '._70dcBq_screen',
            '._70dcBq_screen .xterm-viewport',
          ].join(','),
          important: true,
          properties: [
            { name: 'background', light: 'var(--dsw-static-neutral-bluish-00)', dark: 'var(--dsw-static-neutral-bluish-950)' },
          ],
        }],
      },
      {
        key: 'tabActive',
        group: 'surfaces',
        label: 'compTabActive',
        desc: 'compTabActiveDesc',
        tokens: [{ token: '--dsw-alias-markdown-tag', light: 'var(--dsw-static-neutral-bluish-75)', dark: 'var(--dsw-static-neutral-bluish-850)' }],
      },
      {
        key: 'userBubble',
        group: 'content',
        label: 'compUserBubble',
        desc: 'compUserBubbleDesc',
        tokens: [{ token: '--dsw-specific-bubble', light: 'var(--dsw-static-deepseek-50)', dark: 'var(--dsw-static-neutral-bluish-850)' }],
      },
      {
        key: 'codeBlock',
        group: 'content',
        label: 'compCodeBlock',
        desc: 'compCodeBlockDesc',
        tokens: [
          { token: '--dsw-alias-markdown-code-block', light: 'var(--dsw-static-neutral-bluish-50)', dark: 'var(--dsw-static-neutral-bluish-900)' },
          { token: '--dsw-alias-markdown-code-block-banner', light: 'var(--dsw-static-neutral-bluish-50)', dark: 'var(--dsw-static-neutral-bluish-850)' },
        ],
      },
      {
        key: 'inlineCode',
        group: 'content',
        label: 'compInlineCode',
        desc: 'compInlineCodeDesc',
        tokens: [{ token: '--dsw-alias-markdown-inline-code', light: 'var(--dsw-static-neutral-50)', dark: 'var(--dsw-static-neutral-800)' }],
      },
      {
        key: 'changesSummary',
        group: 'content',
        label: 'compChanges',
        desc: 'compChangesDesc',
        base: { light: 'var(--dsw-static-neutral-bluish-00)', dark: 'var(--dsw-static-neutral-bluish-875)' },
        rules: [{
          selector: '.HOHHba_card',
          important: true,
          properties: [
            { name: 'background', light: 'var(--dsw-static-neutral-bluish-00)', dark: 'var(--dsw-static-neutral-bluish-875)' },
            { name: '--changes-fill', light: 'var(--dsw-static-neutral-50)', dark: 'var(--dsw-static-neutral-850)' },
            { name: '--changes-hover', light: 'var(--dsw-static-neutral-100)', dark: 'var(--dsw-static-neutral-800)' },
          ],
        }],
      },
      {
        key: 'diffAdded',
        group: 'content',
        label: 'compDiffAdded',
        desc: 'compDiffAddedDesc',
        tokens: [
          { token: '--dsw-alias-file-diff-added-bg', light: '#e6f4e7', dark: '#1f3124' },
          { token: '--dsw-alias-file-diff-added-gutter', light: '#edf7ed', dark: '#132016' },
          { token: '--dsw-alias-code-diff-added', light: 'var(--dsw-static-green-500-a08)', dark: 'var(--dsw-static-green-500-a12)' },
        ],
      },
      {
        key: 'diffDeleted',
        group: 'content',
        label: 'compDiffDeleted',
        desc: 'compDiffDeletedDesc',
        tokens: [
          { token: '--dsw-alias-file-diff-deleted-bg', light: '#fce6e2', dark: '#3c1f1b' },
          { token: '--dsw-alias-file-diff-deleted-gutter', light: '#fdece9', dark: '#28130e' },
          { token: '--dsw-alias-code-diff-deleted', light: 'var(--dsw-static-red-600-a08)', dark: 'var(--dsw-static-red-400-a12)' },
        ],
      },
      {
        key: 'documentPreview',
        group: 'content',
        label: 'compDocumentPreview',
        desc: 'compDocumentPreviewDesc',
        tokens: [{ token: '--dsw-alias-bg-document-preview', light: 'var(--dsw-static-neutral-bluish-100)', dark: 'var(--dsw-static-neutral-bluish-950)' }],
      },
      {
        key: 'turnTrigger',
        group: 'content',
        label: 'compTurnTrigger',
        desc: 'compTurnTriggerDesc',
        tokens: [
          { token: '--dsw-alias-turn-trigger-bg', light: 'var(--dsw-alias-markdown-code-block)', dark: 'var(--dsw-alias-interactive-bg-hover)' },
          { token: '--dsw-alias-turn-trigger-bg-hover', light: 'var(--dsw-alias-interactive-bg-hover)', dark: 'var(--dsw-alias-interactive-bg-active)' },
        ],
      },
      {
        key: 'deliverablesCard',
        group: 'content',
        label: 'compDeliverablesCard',
        desc: 'compDeliverablesCardDesc',
        base: { light: 'var(--dsw-static-neutral-50)', dark: 'var(--dsw-static-neutral-850)' },
        rules: [{
          selector: '.K5rwea_file',
          important: true,
          properties: [
            { name: '--deliverable-fill', light: 'var(--dsw-static-neutral-50)', dark: 'var(--dsw-static-neutral-850)' },
            { name: '--deliverable-hover', light: 'var(--dsw-static-neutral-100)', dark: 'var(--dsw-static-neutral-800)' },
          ],
        }],
      },
      {
        key: 'planCard',
        group: 'content',
        label: 'compPlanCard',
        desc: 'compPlanCardDesc',
        base: { light: 'var(--dsw-static-neutral-50)', dark: 'var(--dsw-static-neutral-850)' },
        rules: [{
          selector: '.lLdGaq_card',
          important: true,
          properties: [
            { name: '--plan-card-fill', light: 'var(--dsw-static-neutral-50)', dark: 'var(--dsw-static-neutral-850)' },
            { name: '--plan-card-hover', light: 'var(--dsw-static-neutral-100)', dark: 'var(--dsw-static-neutral-800)' },
          ],
        }],
      },
      {
        key: 'scheduleCard',
        group: 'content',
        label: 'compScheduleCard',
        desc: 'compScheduleCardDesc',
        base: { light: 'var(--dsw-static-neutral-50)', dark: 'var(--dsw-static-neutral-850)' },
        rules: [{
          selector: '.oT5lKa_card',
          important: true,
          properties: [
            { name: '--card-fill', light: 'var(--dsw-static-neutral-50)', dark: 'var(--dsw-static-neutral-850)' },
            { name: '--card-hover', light: 'var(--dsw-static-neutral-100)', dark: 'var(--dsw-static-neutral-800)' },
          ],
        }],
      },
      {
        key: 'menu',
        group: 'float',
        label: 'compMenu',
        desc: 'compMenuDesc',
        tokens: [{ token: '--dsw-menu-surface-fill', light: 'rgba(252, 253, 254, 0.7)', dark: 'rgba(48, 49, 54, 0.64)' }],
      },
      {
        key: 'tooltip',
        group: 'float',
        label: 'compTooltip',
        desc: 'compTooltipDesc',
        tokens: [{ token: '--dsw-alias-tooltip-bg', light: 'var(--dsw-static-neutral-bluish-850)', dark: 'var(--dsw-static-neutral-bluish-750)' }],
      },
      {
        key: 'toast',
        group: 'float',
        label: 'compToast',
        desc: 'compToastDesc',
        tokens: [{ token: '--dsw-alias-toast-bg', light: 'var(--dsw-static-neutral-bluish-800)', dark: 'var(--dsw-static-neutral-bluish-750)' }],
      },
      {
        key: 'mask',
        group: 'float',
        label: 'compMask',
        desc: 'compMaskDesc',
        colorLocked: true,
        tokens: [{ token: '--dsw-alias-bg-mask-1', light: 'rgba(0, 0, 0, 0.24)', dark: 'rgba(0, 0, 0, 0.5)' }],
      },
      {
        key: 'composer',
        group: 'composer',
        label: 'compComposer',
        desc: 'compComposerDesc',
        tokens: [{ token: '--dsw-specific-input-major', light: 'var(--dsw-static-neutral-bluish-00)', dark: 'var(--dsw-static-neutral-bluish-850)' }],
      },
      {
        key: 'composerToolbar',
        group: 'composer',
        label: 'compComposerToolbar',
        desc: 'compComposerToolbarDesc',
        tokens: [
          { token: '--dsw-alias-button-floating-fill', light: 'var(--dsw-static-neutral-bluish-00)', dark: 'var(--dsw-static-neutral-bluish-850)' },
          { token: '--dsw-alias-button-floating-hover', light: 'var(--dsw-static-neutral-bluish-75)', dark: 'var(--dsw-static-neutral-bluish-800)' },
        ],
      },
    ])

    /** Group heading locale keys, in page order. */
    const COMPONENT_GROUPS = Object.freeze([
      { id: 'layout', label: 'groupLayout' },
      { id: 'surfaces', label: 'groupSurfaces' },
      { id: 'content', label: 'groupContent' },
      { id: 'float', label: 'groupFloat' },
      { id: 'composer', label: 'groupComposer' },
    ])

    /** Opacities applied by the recommended-transparency quick action (from the exported preset). */
    const RECOMMENDED_OPACITY = Object.freeze({
      frame: 0,
      sidebar: 0,
      selectedItem: 100,
      hoverHighlight: 100,
      panels: 20,
      dialogs: 80,
      nested: 20,
      grouped: 25,
      settingsCard: 0,
      rightSidebar: 0,
      tabActive: 20,
      userBubble: 50,
      codeBlock: 50,
      inlineCode: 50,
      changesSummary: 50,
      diffAdded: 50,
      diffDeleted: 50,
      documentPreview: 50,
      turnTrigger: 50,
      deliverablesCard: 50,
      planCard: 50,
      scheduleCard: 50,
      menu: 50,
      tooltip: 50,
      toast: 70,
      mask: 75,
      composer: 30,
      composerToolbar: 0,
    })

    // ---------------------------------------------------------------------------
    // DSH suite link — shared module snippet.
    //
    // Every DSH plugin embeds this block verbatim inside its client module
    // scope. It has three jobs:
    //
    //   1. announce this plugin to the other suite plugins (`data-dsh-plus-<id>`);
    //   2. answer "is companion X installed on this page?";
    //   3. show the "install the companion plugin" dialog with a jump button.
    //
    // No imports, no framework dependency: the dialog is plain DOM so every plugin
    // keeps working when any of the others is missing.
    // ---------------------------------------------------------------------------

    /** Companion plugins shipped as separate packages in the DSH suite. */
    const PLUS_SUITE = {
      'dsh-todo': {
        zh: '待办',
        en: 'To-do',
        folder: 'todo',
        descZh: '在会话视图标签栏新增待办面板',
        descEn: 'Adds the To-do panel beside Chat and Trajectory',
      },
      'dsh-quick-actions': {
        zh: '快捷方式',
        en: 'Quick Actions',
        folder: 'quick-actions',
        descZh: '在会话标题栏提供快捷操作与终端启动',
        descEn: 'Adds quick actions and terminal launch to the session header',
      },
      'dsh-personalization': {
        zh: '个性化',
        en: 'Personalization',
        folder: 'personalization',
        descZh: '自定义界面背景与各组件透明度',
        descEn: 'Customizes the page background and component transparency',
      },
      'dsh-modal-motion': {
        zh: '动效增强',
        en: 'Motion',
        folder: 'modal-motion',
        descZh: '为菜单、对话框与面板切换补上统一动画',
        descEn: 'Adds unified motion to menus, dialogs and panel switches',
      },
    }

        /** Id of the injected dialog stylesheet. */
    const PLUS_STYLE_ID = 'dsh-plus-install-hint-styles'
    /** Client context captured by {@link plusInit}; undefined until apply runs. */
    let plusContext = null
    /** Id of this plugin, announced by {@link plusInit}. */
    let plusSelfId = null
    /** Open dialog teardown, so a second open replaces the first. */
    let plusCloseOpenHint = null

    /** Pick the suite language from the page language. @returns whether Chinese copy applies. */
    function plusChinese() {
      const language = (document.documentElement.lang || navigator.language || 'en').toLowerCase()
      return language.startsWith('zh')
    }

    /** Localized copy helper. @param zh - Chinese text. @param en - English text. @returns the active text. */
    function plusCopy(zh, en) {
      return plusChinese() ? zh : en
    }

    /**
     * Announce this plugin to the other suite plugins and capture the client
     * context used by the install dialog.
     * @param ctx - browser Cordis context.
     * @param id - this plugin's package id.
     * @param version - this plugin's version.
     * @returns nothing.
     */
    function plusInit(ctx, id, version) {
      plusContext = ctx
      plusSelfId = id
      document.documentElement.setAttribute('data-dsh-plus-' + id, String(version))
      window.dispatchEvent(new CustomEvent('dsh-plus:ready', { detail: { id, version } }))
      const cleanup = () => {
        document.documentElement.removeAttribute('data-dsh-plus-' + id)
      }
      try {
        if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') ctx.effect(() => cleanup, id + ': plus suite presence')
      } catch {
        // Outside a registered effect the attribute simply lives as long as the page.
      }
    }

    /**
     * Whether a companion plugin's client half is active on this page.
     * @param id - companion package id.
     * @returns whether the companion is installed and mounted.
     */
    function plusPresent(id) {
      return document.documentElement.hasAttribute('data-dsh-plus-' + id)
    }

    /** Inject the install dialog stylesheet once. @returns nothing. */
    function plusInstallStyles() {
      if (document.getElementById(PLUS_STYLE_ID) !== null) return
      const style = document.createElement('style')
      style.id = PLUS_STYLE_ID
      style.textContent = `
    .dsh-plus-hint-overlay {
      position: fixed;
      inset: 0;
      z-index: 2147482000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: rgba(0, 0, 0, 0.42);
      animation: dsh-plus-hint-fade 120ms ease-out;
    }
    .dsh-plus-hint-card {
      box-sizing: border-box;
      width: min(420px, calc(100vw - 48px));
      padding: 20px 20px 16px;
      border: 1px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.12));
      border-radius: 16px;
      background: var(--dsw-alias-bg-layer-2, #23262d);
      box-shadow: var(--dsw-elevation-prominent, 0 18px 60px rgba(0, 0, 0, 0.45));
      color: var(--dsw-alias-label-primary, #e8ecf2);
      font-family: var(--dsw-font-family, inherit);
      font-size: 13px;
      line-height: 1.55;
      animation: dsh-plus-hint-in 150ms cubic-bezier(0.34, 1.28, 0.64, 1);
    }
    .dsh-plus-hint-head {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
    }
    .dsh-plus-hint-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 30px;
      height: 30px;
      border-radius: 9px;
      background: var(--dsw-alias-interactive-bg-hover, rgba(127, 181, 255, 0.14));
      color: var(--dsw-alias-brand-primary, #7fb5ff);
    }
    .dsh-plus-hint-title {
      flex: 1;
      min-width: 0;
      margin: 0;
      font-size: 14px;
      font-weight: 600;
    }
    .dsh-plus-hint-close {
      flex: none;
      width: 26px;
      height: 26px;
      padding: 0;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--dsw-alias-label-secondary, #9aa4b2);
      cursor: pointer;
      font-size: 16px;
      line-height: 1;
    }
    .dsh-plus-hint-close:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.08)); }
    .dsh-plus-hint-body { margin: 0 0 12px; color: var(--dsw-alias-label-secondary, #c2cad6); }
    .dsh-plus-hint-path {
      display: block;
      box-sizing: border-box;
      margin: 0 0 6px;
      padding: 8px 10px;
      overflow-wrap: anywhere;
      border-radius: 9px;
      background: var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.05));
      font-family: var(--dsw-font-family-mono, ui-monospace, monospace);
      font-size: 12px;
      color: var(--dsw-alias-label-primary, #e8ecf2);
    }
    .dsh-plus-hint-foot { margin: 0 0 14px; font-size: 12px; color: var(--dsw-alias-label-tertiary, #8b95a5); }
    .dsh-plus-hint-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
    .dsh-plus-hint-button {
      box-sizing: border-box;
      height: 30px;
      padding: 0 12px;
      border: 1px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.14));
      border-radius: 9px;
      background: transparent;
      color: var(--dsw-alias-label-primary, #e8ecf2);
      font-family: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    .dsh-plus-hint-button:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.08)); }
    .dsh-plus-hint-button.is-primary {
      border-color: transparent;
      background: #3b6ef5;
      color: #fff;
    }
    .dsh-plus-hint-button.is-primary:hover { filter: brightness(1.08); }
    .dsh-plus-hint-status { margin-right: auto; align-self: center; font-size: 12px; color: var(--dsw-alias-label-secondary, #9aa4b2); }
    .dsh-plus-hint-status.is-done { color: var(--dsw-alias-brand-primary, #7fb5ff); }
    @keyframes dsh-plus-hint-fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes dsh-plus-hint-in { from { opacity: 0; transform: scale(0.96) translateY(4px); } to { opacity: 1; transform: scale(1) translateY(0); } }
    @media (prefers-reduced-motion: reduce) {
      .dsh-plus-hint-overlay, .dsh-plus-hint-card { animation: none; }
    }
    `
      document.head.appendChild(style)
    }

    /**
     * Copy text to the clipboard, falling back to a hidden selection.
     * @param text - text to copy.
     * @returns resolves with whether the copy succeeded.
     */
    async function plusCopyText(text) {
      try {
        if (navigator.clipboard !== undefined && navigator.clipboard !== null) {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch {
        // Fall through to the legacy path when the page is not focused or denies clipboard access.
      }
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.left = '-9999px'
        document.body.appendChild(area)
        area.select()
        const copied = document.execCommand('copy')
        area.remove()
        return copied
      } catch {
        return false
      }
    }

    /**
     * Jump to the Plugin Manager main panel.
     * @returns whether the layout service accepted the panel id.
     */
    function plusOpenPluginManager() {
      try {
        if (plusContext !== null && plusContext !== undefined) {
          const layout = plusContext.get('layout')
          if (layout !== undefined && layout !== null && typeof layout.selectPanel === 'function') {
            layout.selectPanel('plugins')
            return true
          }
        }
      } catch {
        // Keep the dialog open with the copied path as the fallback action.
      }
      return false
    }

    /** Close the open install dialog, if any. @returns nothing. */
    function plusCloseHint() {
      if (plusCloseOpenHint !== null) {
        const close = plusCloseOpenHint
        plusCloseOpenHint = null
        close()
      }
    }

    /**
     * Show the "this feature needs companion plugin X" dialog.
     * @param missingId - companion package id that is missing.
     * @param feature - feature line, localized: { zh, en }.
     * @returns nothing.
     */
    function plusOpenInstallHint(missingId, feature) {
      const companion = PLUS_SUITE[missingId]
      if (companion === undefined) return
      plusInstallStyles()
      plusCloseHint()
      const name = plusCopy(companion.zh, companion.en)
      const installer = companion.folder + '/install.cmd'
      const instructions = plusCopy(
        '安装「' + name + '」插件：前往 github.com/12yierye/' + companion.folder + ' ，运行根目录的 install.cmd（Desktop 客户端选 D，npx 服务器选 W）。',
        'Install the "' + name + '" plugin: open github.com/12yierye/' + companion.folder + ' and run install.cmd at its root (D = Desktop client, W = npx server).',
      )
      const previousFocus = document.activeElement
      const overlay = document.createElement('div')
      overlay.className = 'dsh-plus-hint-overlay'
      overlay.setAttribute('data-dsh-plus-hint', missingId)
      const card = document.createElement('div')
      card.className = 'dsh-plus-hint-card'
      card.setAttribute('role', 'dialog')
      card.setAttribute('aria-modal', 'true')
      card.setAttribute('aria-labelledby', 'dsh-plus-hint-title')
      const head = document.createElement('div')
      head.className = 'dsh-plus-hint-head'
      const icon = document.createElement('span')
      icon.className = 'dsh-plus-hint-icon'
      icon.setAttribute('aria-hidden', 'true')
      icon.innerHTML = '<svg width="17" height="17" viewBox="0 0 16 16" fill="none"><path d="M6.2 2.4v2.1M9.8 2.4v2.1M4.6 4.5h6.8v2.6a3.4 3.4 0 0 1-6.8 0V4.5ZM8 10.5v3.1" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      const title = document.createElement('h2')
      title.className = 'dsh-plus-hint-title'
      title.id = 'dsh-plus-hint-title'
      title.textContent = plusCopy('需要安装「' + name + '」插件', 'Install the “' + name + '” plugin')
      const close = document.createElement('button')
      close.type = 'button'
      close.className = 'dsh-plus-hint-close'
      close.setAttribute('aria-label', plusCopy('关闭', 'Close'))
      close.textContent = '×'
      head.append(icon, title, close)
      const body = document.createElement('p')
      body.className = 'dsh-plus-hint-body'
      body.textContent = plusCopy(feature.zh, feature.en) + ' ' + plusCopy('它由独立的「' + name + '」插件提供。', 'It is provided by the separate “' + name + '” plugin.')
      const path = document.createElement('code')
      path.className = 'dsh-plus-hint-path'
      path.textContent = installer
      const foot = document.createElement('p')
      foot.className = 'dsh-plus-hint-foot'
      foot.textContent = plusCopy('在 ' + companion.folder + ' 仓库根目录运行 install.cmd：Desktop 客户端选 D，npx 服务器选 W；装好后重启 DSH Desktop，服务器则重新运行 npx @deepseek-ai/dsh web。', 'Run install.cmd at the root of the ' + companion.folder + ' repository: D for the Desktop client, W for the npx server; restart DSH Desktop afterwards, or rerun npx @deepseek-ai/dsh web on a server.')
      const actions = document.createElement('div')
      actions.className = 'dsh-plus-hint-actions'
      const status = document.createElement('span')
      status.className = 'dsh-plus-hint-status'
      status.setAttribute('role', 'status')
      const later = document.createElement('button')
      later.type = 'button'
      later.className = 'dsh-plus-hint-button'
      later.textContent = plusCopy('稍后', 'Later')
      const copyPath = document.createElement('button')
      copyPath.type = 'button'
      copyPath.className = 'dsh-plus-hint-button'
      copyPath.textContent = plusCopy('复制安装说明', 'Copy install steps')
      const manage = document.createElement('button')
      manage.type = 'button'
      manage.className = 'dsh-plus-hint-button is-primary'
      manage.textContent = plusCopy('打开插件管理器', 'Open Plugin Manager')
      actions.append(status, later, copyPath, manage)
      card.append(head, body, path, foot, actions)
      overlay.appendChild(card)

      /** Tear down the dialog, its listeners, and the focus it borrowed. @returns nothing. */
      const teardown = () => {
        overlay.remove()
        document.removeEventListener('keydown', onKeyDown, true)
        overlay.removeEventListener('pointerdown', onPointerDown)
        if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
          try { previousFocus.focus({ preventScroll: true }) } catch { /* focus target may have moved */ }
        }
      }
      plusCloseOpenHint = teardown
      const onKeyDown = event => {
        if (event.key === 'Escape') {
          event.preventDefault()
          plusCloseHint()
        }
      }
      const onPointerDown = event => {
        if (event.target === overlay) plusCloseHint()
      }
      close.addEventListener('click', teardown)
      later.addEventListener('click', teardown)
      copyPath.addEventListener('click', async () => {
        const copied = await plusCopyText(instructions)
        status.textContent = copied
          ? plusCopy('已复制 ✓', 'Copied ✓')
          : plusCopy('复制失败，请手动按上方说明安装', 'Copy failed; follow the steps above')
        status.classList.toggle('is-done', copied)
        if (copied) window.setTimeout(() => { if (status.isConnected) status.textContent = '' }, 2200)
      })
      manage.addEventListener('click', () => {
        const jumped = plusOpenPluginManager()
        if (jumped) {
          teardown()
          return
        }
        status.textContent = plusCopy('插件管理器不可用，请按上方说明手动安装', 'Plugin Manager unavailable; follow the steps above')
      })
      document.addEventListener('keydown', onKeyDown, true)
      overlay.addEventListener('pointerdown', onPointerDown)
      document.body.appendChild(overlay)
      try { manage.focus({ preventScroll: true }) } catch { /* focus is best-effort */ }
    }

    // ---------------------------------------------------------------- model

    /**
     * Build the default state of every adjustable component.
     * @returns key to `{ color, opacity }` map.
     */
    function defaultComponents() {
      const components = {}
      for (const component of COMPONENTS) components[component.key] = { color: null, opacity: 100 }
      return components
    }

    /**
     * Build a fresh default preference object.
     * @returns a newly allocated default preference.
     */
    function defaultSettings() {
      return {
        version: 2,
        enabled: true,
        background: { kind: 'none', image: null, dim: 0.35, blur: 0 },
        components: defaultComponents(),
      }
    }

    /**
     * Clamp one numeric field, falling back when the stored value is unusable.
     * @param value - candidate number.
     * @param min - lower bound.
     * @param max - upper bound.
     * @param fallback - value used when the candidate is not a finite number.
     * @returns the clamped number.
     */
    function clampNumber(value, min, max, fallback) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
      return Math.min(max, Math.max(min, value))
    }

    /**
     * Normalize one stored opacity percentage.
     * @param value - candidate percentage.
     * @returns an integer from 0 through 100.
     */
    function clampPercent(value) {
      return Math.round(clampNumber(value, 0, 100, 100))
    }

    /**
     * Normalize one stored color.
     * @param value - candidate CSS hex color.
     * @returns `#rrggbb` in lower case, or null for "follow the theme".
     */
    function sanitizeColor(value) {
      return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null
    }

    /**
     * Whether a stored image value is an uploaded data URL.
     * @param value - candidate image source.
     * @returns whether the source may be rendered.
     */
    function isSupportedImage(value) {
      return typeof value === 'string'
        && value.length > 0
        && value.length <= MAX_IMAGE_CHARS
        && value.indexOf('data:image/') === 0
    }

    /** v1 opacity keys mapped onto their closest v2 component. */
    const LEGACY_OPACITY_KEYS = Object.freeze({
      frame: 'base',
      sidebar: 'sidebar',
      panels: 'panels',
      composer: 'input',
      menu: 'overlay',
    })

    /**
     * v1 opacity key owning a v2 component key.
     * @param key - v2 component key.
     * @returns the v1 key, or a key absent from v1 data.
     */
    function legacyComponentKey(key) {
      return LEGACY_OPACITY_KEYS[key] === undefined ? `__none__${key}` : LEGACY_OPACITY_KEYS[key]
    }

    /**
     * Normalize the component map.
     * @param input - stored component map, or a legacy opacity map.
     * @param legacy - whether `input` is the v1 opacity map (old keys).
     * @returns complete key to `{ color, opacity }` map.
     */
    function sanitizeComponents(input, legacy) {
      const result = defaultComponents()
      if (typeof input !== 'object' || input === null) return result
      for (const component of COMPONENTS) {
        const state = result[component.key]
        const direct = input[component.key]
        if (typeof direct === 'object' && direct !== null) {
          state.color = sanitizeColor(direct.color)
          state.opacity = clampPercent(direct.opacity)
          continue
        }
        if (legacy === true && typeof input[legacyComponentKey(component.key)] === 'number') {
          state.opacity = clampPercent(input[legacyComponentKey(component.key)])
        }
      }
      return result
    }

    /**
     * Normalize any parsed preference (v2, or v1 for migration) into the
     * supported shape; unknown or malformed fields fall back to defaults so a
     * hand-edited storage entry can never break the page.
     * @param input - parsed storage value or a page-built candidate.
     * @returns a complete, valid preference object.
     */
    function sanitizeSettings(input) {
      const defaults = defaultSettings()
      if (typeof input !== 'object' || input === null) return defaults
      const background = typeof input.background === 'object' && input.background !== null ? input.background : {}
      const legacy = input.version !== 2 && typeof input.components !== 'object'
      const kind = BACKGROUND_KINDS.indexOf(background.kind) === -1 ? 'none' : background.kind
      return {
        version: 2,
        enabled: input.enabled !== false,
        background: {
          kind,
          image: isSupportedImage(background.image) ? background.image : null,
          dim: Math.round(clampNumber(background.dim, 0, 0.85, defaults.background.dim) * 100) / 100,
          blur: Math.round(clampNumber(background.blur, 0, 24, defaults.background.blur)),
        },
        components: sanitizeComponents(legacy ? input.opacity : input.components, legacy),
      }
    }

    /**
     * Detach a preference from its previous object identity.
     * @param settings - preference to copy.
     * @returns a detached copy safe for in-place field edits.
     */
    function cloneSettings(settings) {
      const components = {}
      for (const component of COMPONENTS) {
        const state = settings.components[component.key]
        components[component.key] = { color: state.color, opacity: state.opacity }
      }
      return {
        version: 2,
        enabled: settings.enabled,
        background: Object.assign({}, settings.background),
        components,
      }
    }

    /**
     * Resolve the browser storage, tolerating a throwing accessor.
     * @returns the storage object, or null when unavailable.
     */
    function getStorage() {
      try {
        const storage = window.localStorage
        return storage === undefined || storage === null ? null : storage
      } catch (error) {
        return null
      }
    }

    /**
     * Read and normalize the persisted preference (migrating v1 data), then
     * join the separately stored image payload.
     * @returns the stored preference, or defaults when absent or unreadable.
     */
    function readSettings() {
      const storage = getStorage()
      if (storage === null) return defaultSettings()
      let settings = null
      try {
        const raw = storage.getItem(STORAGE_KEY)
        if (raw !== null) settings = sanitizeSettings(JSON.parse(raw))
        else {
          const legacy = storage.getItem(LEGACY_STORAGE_KEY)
          if (legacy !== null) settings = sanitizeSettings(JSON.parse(legacy))
        }
      } catch (error) {
        settings = null
      }
      if (settings === null) settings = defaultSettings()
      try {
        const image = storage.getItem(IMAGE_KEY)
        if (isSupportedImage(image)) settings.background.image = image
      } catch (error) {
        settings.background.image = null
      }
      return settings
    }

    /**
     * Replace the persisted preference. The image payload lives under its own
     * key, so changing an opacity never rewrites the (potentially large) data URL.
     * @param settings - preference to store.
     * @returns whether the write succeeded (quota or storage failures return false).
     */
    function persistSettings(settings) {
      const storage = getStorage()
      if (storage === null) return false
      const image = settings.background.image
      const compact = cloneSettings(settings)
      compact.background.image = null
      try {
        const storedImage = storage.getItem(IMAGE_KEY)
        if (image === null) {
          if (storedImage !== null) storage.removeItem(IMAGE_KEY)
        } else if (storedImage !== image) {
          storage.setItem(IMAGE_KEY, image)
        }
        storage.setItem(STORAGE_KEY, JSON.stringify(compact))
        return true
      } catch (error) {
        return false
      }
    }

    // ------------------------------------------------------------- backdrop

    /**
     * Quote one image source as a CSS `url()` value.
     * @param value - data URL or http(s) URL.
     * @returns a CSS url() token.
     */
    function cssUrl(value) {
      return 'url("' + value.replace(/["\\\n\r]/g, '') + '")'
    }

    /**
     * Write or remove one inline custom property on an element.
     * @param element - target element.
     * @param name - CSS custom property name.
     * @param value - value to set, or null to remove.
     * @returns nothing.
     */
    function setCustomProperty(element, name, value) {
      if (value === null) element.style.removeProperty(name)
      else element.style.setProperty(name, value)
    }

    // ------------------------------------------------------------- opacity

    /**
     * Compose one fill color at a kept percentage.
     * @param color - CSS color or `var()` reference.
     * @param percent - kept share of the color, from 0 through 100.
     * @returns an opaque color at 100, otherwise a `color-mix()` expression.
     */
    function fillExpression(color, percent) {
      if (percent >= 100) return color
      return 'color-mix(in srgb, ' + color + ' ' + percent + '%, transparent)'
    }

    /**
     * Build the token override layer for the configured component colors and opacities.
     * @param themeTokens - active theme's token map, used for custom themes.
     * @param components - per-component state.
     * @returns token name to `{ light, dark }` value map; empty when every component is untouched.
     */
    function buildOverrideTokens(themeTokens, components) {
      const tokens = {}
      for (const component of COMPONENTS) {
        if (component.tokens === undefined) continue
        const state = components[component.key]
        if (state.opacity >= 100 && state.color === null) continue
        for (const surface of component.tokens) {
          if (state.color !== null) {
            const value = fillExpression(state.color, state.opacity)
            tokens[surface.token] = { light: value, dark: value }
            continue
          }
          const themed = typeof themeTokens[surface.token] === 'string' ? themeTokens[surface.token] : null
          tokens[surface.token] = {
            light: fillExpression(themed === null ? surface.light : themed, state.opacity),
            dark: fillExpression(themed === null ? surface.dark : themed, state.opacity),
          }
        }
      }
      return tokens
    }

    /**
     * Build CSS rules for components whose host surface reads local custom
     * properties instead of theme tokens (for example the changed-files card
     * header). The selectors name the shipped stylesheet classes; they degrade
     * to a no-op when a host upgrade renames them.
     * @param components - per-component state.
     * @returns generated CSS text; empty when every hook surface is untouched.
     */
    function buildDynamicRules(components) {
      const blocks = []
      for (const component of COMPONENTS) {
        if (component.rules === undefined) continue
        const state = components[component.key]
        if (state.opacity >= 100 && state.color === null) continue
        for (const rule of component.rules) {
          const suffix = rule.important === true ? ' !important' : ''
          const render = mode => rule.properties
            .map(property => property.name + ':' + fillExpression(state.color !== null ? state.color : property[mode], state.opacity) + suffix)
            .join(';')
          blocks.push(rule.selector + '{' + render('light') + '}')
          if (state.color === null) blocks.push('body[data-ds-dark-theme] ' + rule.selector + '{' + render('dark') + '}')
        }
      }
      return blocks.join('\n')
    }

    // -------------------------------------------------------------- engine

    /**
     * Live appearance owner: reads the preference, applies the backdrop, the
     * token override layer, and the CSS-hook rules for un-tokenized host
     * surfaces, then persists page edits.
     * @param ctx - browser Cordis context providing `theme`.
     * @param dynamicStyle - element whose text receives the generated CSS-hook rules.
     * @returns the engine facade used by the settings page.
     */
    function createEngine(ctx, dynamicStyle) {
      let settings = readSettings()
      let overrideDispose = null
      let disposed = false
      let bodyState = null

      /**
       * Project the background preference onto the body attributes and custom
       * properties the stylesheet reads.
       * @returns nothing.
       */
      function applyBackdrop() {
        const body = document.body
        if (body === null) return
        bodyState = body
        const enabled = settings.enabled
        body.toggleAttribute('data-dsp-enabled', enabled)
        if (!enabled) {
          body.removeAttribute('data-dsp-bg')
          setCustomProperty(body, '--dsp-bg-image', null)
          setCustomProperty(body, '--dsp-bg-dim', null)
          setCustomProperty(body, '--dsp-bg-blur', null)
          setCustomProperty(body, '--dsp-bg-filter', null)
          return
        }
        const background = settings.background
        body.setAttribute('data-dsp-bg', background.kind)
        setCustomProperty(body, '--dsp-bg-image',
          background.kind === 'image' && background.image !== null ? cssUrl(background.image) : null)
        setCustomProperty(body, '--dsp-bg-dim',
          background.kind === 'image' && background.dim > 0 ? 'rgba(0, 0, 0, ' + background.dim + ')' : null)
        setCustomProperty(body, '--dsp-bg-blur',
          background.kind === 'image' && background.blur > 0 ? background.blur + 'px' : null)
        setCustomProperty(body, '--dsp-bg-filter',
          background.kind === 'image' && background.blur > 0 ? 'blur(' + background.blur + 'px)' : null)
      }

      /**
       * Stack (or clear) the token override layer for the configured components.
       * @returns nothing.
       */
      function applyComponents() {
        if (overrideDispose !== null) {
          overrideDispose()
          overrideDispose = null
        }
        if (!settings.enabled) return
        const tokens = buildOverrideTokens(ctx.theme.getTheme().active.tokens, settings.components)
        if (Object.keys(tokens).length === 0) return
        overrideDispose = ctx.theme.overrideTokens(PLUGIN_ID, tokens)
      }

      /** Write (or clear) the generated CSS-hook rules. @returns nothing. */
      function applyDynamicRules() {
        dynamicStyle.textContent = settings.enabled ? buildDynamicRules(settings.components) : ''
      }

      /** Apply all three layers. @returns nothing. */
      function apply() {
        if (disposed) return
        applyBackdrop()
        applyComponents()
        applyDynamicRules()
      }

      /**
       * Replace the preference, apply it, and persist it; a failed write rolls
       * the in-memory state back so the page never shows an unsaved value.
       * @param next - complete candidate preference.
       * @returns whether the change persisted.
       */
      function update(next) {
        const previous = settings
        const candidate = sanitizeSettings(next)
        settings = candidate
        apply()
        if (persistSettings(candidate)) return true
        settings = previous
        apply()
        return false
      }

      /** Re-read storage (another window changed it) and re-apply. @returns nothing. */
      function reload() {
        settings = readSettings()
        apply()
      }

      /**
       * Resolve the component's current theme color for the color panel: the
       * active theme's own value for its first token when that value is a plain
       * color, else the shipped light/dark definition, resolved against the
       * live document. Values this plugin itself mixed for opacity are skipped
       * so the panel always opens on the component's opaque base color.
       * @param key - component key.
       * @returns the `#rrggbb` color the panel should open with.
       */
      function resolveColor(key) {
        const component = COMPONENTS.find(item => item.key === key)
        if (component === undefined) return '#808080'
        const theme = ctx.theme.getTheme()
        const active = theme.active === undefined || theme.active === null ? null : theme.active
        const dark = active !== null && active.colorScheme === 'dark'
        if (component.base !== undefined) {
          return resolveColorExpression(dark ? component.base.dark : component.base.light)
        }
        const surface = component.tokens === undefined ? null : component.tokens[0]
        if (surface === null) return '#808080'
        const themed = active === null || active.tokens === undefined ? undefined : active.tokens[surface.token]
        const usable = typeof themed === 'string' && !/color-mix\(/i.test(themed) ? themed : null
        return resolveColorExpression(usable !== null
          ? usable
          : (dark ? surface.dark : surface.light))
      }

      /** Remove everything this engine wrote. @returns nothing. */
      function dispose() {
        disposed = true
        const body = bodyState
        if (body !== null) {
          body.removeAttribute('data-dsp-enabled')
          body.removeAttribute('data-dsp-bg')
          setCustomProperty(body, '--dsp-bg-image', null)
          setCustomProperty(body, '--dsp-bg-dim', null)
          setCustomProperty(body, '--dsp-bg-blur', null)
          setCustomProperty(body, '--dsp-bg-filter', null)
        }
        if (overrideDispose !== null) {
          overrideDispose()
          overrideDispose = null
        }
        if (dynamicStyle.isConnected) dynamicStyle.textContent = ''
      }

      return {
        apply,
        update,
        reload,
        dispose,
        resolveColor,
        get: () => settings,
      }
    }

    // ----------------------------------------------------------- stylesheet

    /** Stylesheet owned by this plugin: the global backdrop plus the settings page. */
    const STYLESHEET = `
body[data-dsp-enabled]::before {
  content: '';
  position: fixed;
  inset: calc(-1 * var(--dsp-bg-blur, 0px));
  z-index: -1;
  pointer-events: none;
  background-color: var(--dsw-static-neutral-bluish-00);
  background-image: none;
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  filter: var(--dsp-bg-filter, none);
}
body[data-dsp-enabled][data-ds-dark-theme]::before {
  background-color: var(--dsw-static-neutral-bluish-950);
}
body[data-dsp-enabled][data-dsp-bg='image']::before {
  background-image: linear-gradient(var(--dsp-bg-dim, transparent), var(--dsp-bg-dim, transparent)), var(--dsp-bg-image, none);
}
.dsp-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  max-width: 780px;
  color: var(--dsw-alias-label-primary);
}
.dsp-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
  color: var(--dsw-alias-label-primary);
}
.dsp-intro {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.dsp-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.dsp-groupHead {
  margin: 8px 0 0;
  font-size: 12px;
  font-weight: 600;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.dsp-rows {
  display: flex;
  flex-direction: column;
  width: 100%;
}
.dsp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 0;
  border-bottom: .5px solid var(--dsw-alias-border-l2);
}
.dsp-row:last-child {
  border-bottom: none;
}
.dsp-rowStack {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 0;
  border-bottom: .5px solid var(--dsw-alias-border-l2);
}
.dsp-rowStack:last-child {
  border-bottom: none;
}
.dsp-rowText {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}
.dsp-rowStack .dsp-rowText {
  flex: none;
}
.dsp-rowTitle {
  font-size: 14px;
  font-weight: 400;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
}
.dsp-rowDesc {
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.dsp-control {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.dsp-controlStack {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.dsp-error {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
}
.dsp-switch {
  box-sizing: border-box;
  position: relative;
  flex: 0 0 auto;
  width: 36px;
  height: 20px;
  padding: 2px;
  border: 0;
  border-radius: 999px;
  background: var(--dsw-alias-border-l3);
  cursor: pointer;
}
.dsp-switch[aria-checked='true'] {
  background: var(--dsw-alias-brand-primary);
}
.dsp-switch:disabled {
  cursor: default;
  opacity: .5;
}
.dsp-switch:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsp-switchThumb {
  display: block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--dsw-alias-label-primary-foreground);
  transition: transform .12s ease;
}
.dsp-switch[aria-checked='true'] .dsp-switchThumb {
  transform: translateX(16px);
}
.dsp-segmented {
  display: flex;
  flex: 1 1 100%;
  flex-wrap: wrap;
  gap: 8px;
}
.dsp-segment {
  box-sizing: border-box;
  flex: 1 1 120px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 34px;
  padding: 0 14px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  cursor: pointer;
}
.dsp-segment:hover:not([aria-pressed='true']) {
  background: var(--dsw-alias-interactive-bg-hover);
}
.dsp-segment[aria-pressed='true'] {
  background: var(--dsw-alias-bg-module-platform);
  border-color: var(--dsw-static-neutral-bluish-400);
}
.dsp-segment:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsp-imageControls {
  display: flex;
  flex: 1 1 100%;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.dsp-fileInput {
  display: none;
}
.dsp-hintText {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.dsp-input {
  box-sizing: border-box;
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0 12px;
  border: .5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-3);
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  color: var(--dsw-alias-label-primary);
}
.dsp-input::placeholder {
  color: var(--dsw-alias-label-dimmed);
}
.dsp-input:focus-visible {
  outline: none;
  border-color: var(--dsw-alias-state-business-primary);
}
.dsp-button {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 34px;
  padding: 0 14px;
  border: none;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  cursor: pointer;
}
.dsp-button:disabled {
  opacity: .4;
  cursor: not-allowed;
}
.dsp-button.dsp-outline {
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, .5px) var(--dsw-alias-border-l3);
}
.dsp-button.dsp-outline:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
}
.dsp-button:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsp-componentControl {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.dsp-colorSwatch {
  box-sizing: border-box;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: .5px solid var(--dsw-alias-border-l3);
  border-radius: 50%;
  cursor: pointer;
}
.dsp-colorSwatch:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsp-autoButton {
  box-sizing: border-box;
  flex: none;
  height: 28px;
  padding: 0 10px;
  border: .5px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.dsp-autoButton:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.dsp-autoButton[aria-pressed='true'] {
  background: var(--dsw-alias-bg-module-platform);
  border-color: var(--dsw-static-neutral-bluish-400);
  color: var(--dsw-alias-label-primary);
}
.dsp-autoButton:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsp-colorAnchor {
  display: inline-flex;
  align-items: center;
  flex: none;
}
.dsp-colorPanel {
  position: fixed;
  z-index: 2147483000;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 250px;
  padding: 12px;
  border: .5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsw-elevation-prominent);
  color: var(--dsw-alias-label-primary);
}
.dsp-colorPanelHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dsp-colorPanelTitle {
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
}
.dsp-colorClose {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}
.dsp-colorClose:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.dsp-colorClose:focus-visible,
.dsp-colorPreset:focus-visible,
.dsp-colorAutoLink:focus-visible,
.dsp-colorSwatch:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsp-colorBoard {
  position: relative;
  height: 132px;
  border-radius: var(--dsw-radius-sm);
  overflow: hidden;
  cursor: crosshair;
  touch-action: none;
}
.dsp-colorBoardWhite {
  position: absolute;
  inset: 0;
  background: linear-gradient(to right, #ffffff, rgba(255, 255, 255, 0));
  pointer-events: none;
}
.dsp-colorBoardBlack {
  position: absolute;
  inset: 0;
  background: linear-gradient(to top, #000000, rgba(0, 0, 0, 0));
  pointer-events: none;
}
.dsp-colorCursor {
  position: absolute;
  width: 12px;
  height: 12px;
  margin: -6px 0 0 -6px;
  border: 2px solid #ffffff;
  border-radius: 50%;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35);
  pointer-events: none;
}
.dsp-hue {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 14px;
  margin: 0;
  border-radius: 999px;
  background: linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%);
  cursor: pointer;
}
.dsp-hue::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border: 1px solid rgba(0, 0, 0, 0.25);
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
}
.dsp-hue::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border: 1px solid rgba(0, 0, 0, 0.25);
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
}
.dsp-hue:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsp-colorPanelRow {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dsp-colorPreview {
  box-sizing: border-box;
  flex: none;
  width: 28px;
  height: 28px;
  border: .5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm);
}
.dsp-colorHex {
  height: 28px;
  font-size: 12px;
  letter-spacing: .02em;
}
.dsp-colorPresets {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 6px;
}
.dsp-colorPreset {
  box-sizing: border-box;
  width: 100%;
  aspect-ratio: 1;
  padding: 0;
  border: .5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-xs);
  cursor: pointer;
}
.dsp-colorAutoLink {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.dsp-colorAutoLink:hover {
  color: var(--dsw-alias-label-primary);
}
.dsp-slider {
  -webkit-appearance: none;
  appearance: none;
  flex: none;
  width: 132px;
  height: 20px;
  background: transparent;
  cursor: pointer;
}
.dsp-slider::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 999px;
  background: linear-gradient(to right, var(--dsw-alias-brand-primary) var(--dsp-fill, 0%), var(--dsw-alias-border-l3) var(--dsp-fill, 0%));
}
.dsp-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 16px;
  height: 16px;
  margin-top: -6px;
  border: none;
  border-radius: 50%;
  background: var(--dsw-alias-brand-primary);
  box-shadow: var(--dsw-shadow-lv1);
}
.dsp-slider::-moz-range-track {
  height: 4px;
  border-radius: 999px;
  background: var(--dsw-alias-border-l3);
}
.dsp-slider::-moz-range-progress {
  height: 4px;
  border-radius: 999px;
  background: var(--dsw-alias-brand-primary);
}
.dsp-slider::-moz-range-thumb {
  width: 16px;
  height: 16px;
  border: none;
  border-radius: 50%;
  background: var(--dsw-alias-brand-primary);
  box-shadow: var(--dsw-shadow-lv1);
}
.dsp-slider:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
  border-radius: 999px;
}
.dsp-sliderRow {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.dsp-stepper {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  flex: none;
  height: 26px;
  padding: 0 3px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-module-platform);
}
.dsp-stepper:focus-within {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsp-stepperButton {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.dsp-stepperButton:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.dsp-stepperButton:active {
  background: var(--dsw-alias-interactive-bg-active);
}
.dsp-stepperButton:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsp-stepperInput {
  box-sizing: border-box;
  width: 34px;
  height: 20px;
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  font-size: 12px;
  line-height: 20px;
  text-align: center;
  color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums;
}
.dsp-stepperInput:focus {
  outline: none;
}
.dsp-stepperUnit {
  padding: 0 4px 0 0;
  font-size: 11px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
@media (width<=900px) {
  .dsp-row {
    flex-direction: column;
    align-items: stretch;
  }
  .dsp-componentControl {
    flex-wrap: wrap;
  }
  .dsp-slider {
    flex: 1;
    width: auto;
    min-width: 90px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dsp-switchThumb {
    transition: none;
  }
}
`

    /**
     * Insert the plugin-owned stylesheet into the document head.
     * @returns a cleanup that removes the inserted element.
     */
    function installStylesheet() {
      const tag = document.createElement('style')
      tag.id = PLUGIN_ID + '-styles'
      tag.setAttribute('data-plugin', PLUGIN_ID)
      tag.textContent = STYLESHEET
      document.head.appendChild(tag)
      return () => {
        tag.remove()
      }
    }

    /**
     * Create the plugin-owned style element that carries the generated
     * CSS-hook rules (its text is replaced on every apply).
     * @returns the inserted element.
     */
    function createDynamicStyle() {
      const tag = document.createElement('style')
      tag.id = PLUGIN_ID + '-dynamic'
      tag.setAttribute('data-plugin', PLUGIN_ID + '-dynamic')
      document.head.appendChild(tag)
      return tag
    }

    // ---------------------------------------------------------------- image

    /**
     * Decode one picked image file and downsample it to a storage-sized data URL.
     * @param file - file chosen through the hidden file input.
     * @returns the data URL, or null when the image cannot fit the storage limit.
     */
    function readImageFile(file) {
      return new Promise((resolve, reject) => {
        if (typeof FileReader !== 'function' || typeof Image !== 'function') {
          reject(new Error('unsupported'))
          return
        }
        if (typeof file.type === 'string' && file.type.indexOf('image/') !== 0) {
          reject(new Error('not-an-image'))
          return
        }
        const reader = new FileReader()
        reader.onerror = () => {
          reject(new Error('read-failed'))
        }
        reader.onload = () => {
          const source = typeof reader.result === 'string' ? reader.result : ''
          if (source === '') {
            reject(new Error('read-failed'))
            return
          }
          const image = new Image()
          image.onerror = () => {
            reject(new Error('decode-failed'))
          }
          image.onload = () => {
            const longest = Math.max(image.naturalWidth, image.naturalHeight)
            const maxEdge = 1920
            const scale = longest > maxEdge ? maxEdge / longest : 1
            const width = Math.max(1, Math.round(image.naturalWidth * scale))
            const height = Math.max(1, Math.round(image.naturalHeight * scale))
            const canvas = document.createElement('canvas')
            canvas.width = width
            canvas.height = height
            const context = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null
            if (context !== null) {
              context.drawImage(image, 0, 0, width, height)
              const first = canvas.toDataURL('image/webp', 0.85)
              if (first.length <= MAX_IMAGE_CHARS) {
                resolve(first)
                return
              }
              const second = canvas.toDataURL('image/webp', 0.6)
              resolve(second.length <= MAX_IMAGE_CHARS ? second : null)
              return
            }
            resolve(source.length <= MAX_IMAGE_CHARS ? source : null)
          }
          image.src = source
        }
        reader.readAsDataURL(file)
      })
    }

    // -------------------------------------------------------------- colors

    /** Preset chips offered by the color panel. */
    const COLOR_PRESETS = Object.freeze([
      '#0f1115', '#43454a', '#7f8287', '#cfd3d6', '#f1f3f5', '#ffffff',
      '#4176e6', '#7aaaff', '#22c55e', '#4ed17e', '#f59e0b', '#f7ad31',
      '#ef4444', '#f25a5a', '#8b5cf6', '#c084fc',
    ])

    /**
     * Parse one hex color, accepting short and alpha-suffixed forms.
     * @param value - `#rgb`, `#rgba`, `#rrggbb`, or `#rrggbbaa` candidate.
     * @returns RGB channels, or null when the value is not a hex color.
     */
    function hexToRgb(value) {
      if (typeof value !== 'string') return null
      const match = /^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim())
      if (match === null) return null
      let hex = match[1]
      if (hex.length === 3 || hex.length === 4) {
        hex = hex.slice(0, 3).split('').map(character => character + character).join('')
      }
      if (hex.length === 8) hex = hex.slice(0, 6)
      const numeric = Number.parseInt(hex, 16)
      if (!Number.isFinite(numeric)) return null
      return { r: (numeric >> 16) & 255, g: (numeric >> 8) & 255, b: numeric & 255 }
    }

    /**
     * Format RGB channels as a lower-case hex color.
     * @param r - red channel.
     * @param g - green channel.
     * @param b - blue channel.
     * @returns the `#rrggbb` string.
     */
    function rgbToHex(r, g, b) {
      const channel = value => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')
      return '#' + channel(r) + channel(g) + channel(b)
    }

    /**
     * Convert RGB channels to HSV.
     * @param r - red channel (0-255).
     * @param g - green channel (0-255).
     * @param b - blue channel (0-255).
     * @returns hue in degrees, saturation and value from 0 to 1.
     */
    function rgbToHsv(r, g, b) {
      const red = r / 255
      const green = g / 255
      const blue = b / 255
      const max = Math.max(red, green, blue)
      const min = Math.min(red, green, blue)
      const delta = max - min
      let hue = 0
      if (delta !== 0) {
        if (max === red) hue = ((green - blue) / delta) % 6
        else if (max === green) hue = (blue - red) / delta + 2
        else hue = (red - green) / delta + 4
        hue *= 60
        if (hue < 0) hue += 360
      }
      return { h: hue, s: max === 0 ? 0 : delta / max, v: max }
    }

    /**
     * Convert HSV to RGB channels.
     * @param hsv - hue in degrees, saturation and value from 0 to 1.
     * @returns RGB channels from 0 to 255.
     */
    function hsvToRgb(hsv) {
      const chroma = hsv.v * hsv.s
      const segment = hsv.h / 60
      const x = chroma * (1 - Math.abs((segment % 2) - 1))
      const match = hsv.v - chroma
      let red = 0
      let green = 0
      let blue = 0
      if (segment < 1) { red = chroma; green = x } else if (segment < 2) { red = x; green = chroma } else if (segment < 3) { green = chroma; blue = x } else if (segment < 4) { green = x; blue = chroma } else if (segment < 5) { red = x; blue = chroma } else { red = chroma; blue = x }
      return { r: (red + match) * 255, g: (green + match) * 255, b: (blue + match) * 255 }
    }

    /**
     * Format HSV as a lower-case hex color.
     * @param hsv - hue in degrees, saturation and value from 0 to 1.
     * @returns the `#rrggbb` string.
     */
    function hsvToHex(hsv) {
      const rgb = hsvToRgb(hsv)
      return rgbToHex(rgb.r, rgb.g, rgb.b)
    }

    /**
     * Parse a hex color into HSV, falling back to a neutral blue.
     * @param value - hex color candidate.
     * @returns HSV channels.
     */
    function hexToHsv(value) {
      const rgb = hexToRgb(value)
      if (rgb === null) return { h: 214, s: 0.55, v: 0.9 }
      return rgbToHsv(rgb.r, rgb.g, rgb.b)
    }

    /**
     * Resolve a component's theme color expression to the hex color the color
     * panel should open with. Accepts literal hex/rgb values and `var(--token)`
     * references read from the live document; anything else falls back to the
     * neutral picker color so the panel always opens on a valid color.
     * @param expression - color expression from a component definition or theme.
     * @returns a `#rrggbb` string.
     */
    function resolveColorExpression(expression) {
      if (typeof expression !== 'string') return '#808080'
      const trimmed = expression.trim()
      const literal = hexToRgb(trimmed)
      if (literal !== null) return rgbToHex(literal.r, literal.g, literal.b)
      const rgbMatch = /^rgba?\(([^)]+)\)$/i.exec(trimmed)
      if (rgbMatch !== null) {
        const parts = rgbMatch[1].split(/[,\s/]+/).filter(Boolean).map(Number)
        if (parts.length >= 3 && parts.slice(0, 3).every(value => Number.isFinite(value))) {
          return rgbToHex(parts[0], parts[1], parts[2])
        }
      }
      const varMatch = /^var\(\s*(--[a-z0-9-]+)\s*\)$/i.exec(trimmed)
      if (varMatch !== null && typeof document !== 'undefined') {
        const computed = window.getComputedStyle(document.body).getPropertyValue(varMatch[1]).trim()
        if (computed !== '') return resolveColorExpression(computed)
        return '#808080'
      }
      return '#808080'
    }

    // ------------------------------------------------------------------ UI

    /**
     * One settings row: title and description on the left, control on the right.
     * @param props - `title`, optional `desc`, optional `control`, optional `stacked`.
     * @returns the row element.
     */
    function Row(props) {
      return h('div', { className: props.stacked === true ? 'dsp-rowStack' : 'dsp-row' },
        h('div', { className: 'dsp-rowText' },
          h('div', { className: 'dsp-rowTitle' }, props.title),
          props.desc === undefined ? null : h('div', { className: 'dsp-rowDesc' }, props.desc)),
        props.control === undefined
          ? null
          : h('div', { className: props.stacked === true ? 'dsp-controlStack' : 'dsp-control' }, props.control))
    }

    /**
     * Compact custom stepper for one slider's value: ± buttons around an
     * editable number, with the unit inside the pill. Typing commits valid
     * values, Enter and blur normalize, and the up/down arrow keys step.
     * @param props - `value`, `min`, `max`, `step`, `unit`, `label`, `t`, and `onChange`.
     * @returns the stepper element tree.
     */
    function NumberField(props) {
      const state = React.useState(String(props.value))
      const text = state[0]
      const setText = state[1]
      React.useEffect(() => {
        setText(String(props.value))
      }, [props.value])
      const normalize = (raw) => {
        const parsed = Number(raw)
        if (raw === '' || !Number.isFinite(parsed)) return props.value
        const clamped = Math.min(props.max, Math.max(props.min, parsed))
        return Math.round(clamped / props.step) * props.step
      }
      const commit = (raw) => {
        const next = normalize(raw)
        setText(String(next))
        props.onChange(next)
      }
      const adjust = (direction) => {
        const next = normalize(String(props.value + direction * props.step))
        setText(String(next))
        props.onChange(next)
      }
      return h('span', { className: 'dsp-stepper' },
        h('button', {
          type: 'button',
          className: 'dsp-stepperButton',
          'aria-label': props.t('numberDecrease'),
          onClick: () => adjust(-1),
        }, h('svg', { width: 9, height: 9, viewBox: '0 0 9 9', 'aria-hidden': 'true', focusable: 'false' },
          h('path', { d: 'M1.5 4.5h6', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))),
        h('input', {
          type: 'text',
          className: 'dsp-stepperInput',
          inputMode: 'numeric',
          maxLength: 4,
          value: text,
          'aria-label': props.label,
          role: 'spinbutton',
          'aria-valuemin': props.min,
          'aria-valuemax': props.max,
          'aria-valuenow': props.value,
          'aria-valuetext': props.value + ' ' + props.unit,
          onChange: (event) => {
            const raw = event.target.value.replace(/[^0-9]/g, '')
            setText(raw)
            if (raw !== '') props.onChange(normalize(raw))
          },
          onBlur: (event) => commit(event.target.value),
          onKeyDown: (event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit(event.currentTarget.value)
              return
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault()
              adjust(1)
              return
            }
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              adjust(-1)
            }
          },
        }),
        h('span', { className: 'dsp-stepperUnit' }, props.unit),
        h('button', {
          type: 'button',
          className: 'dsp-stepperButton',
          'aria-label': props.t('numberIncrease'),
          onClick: () => adjust(1),
        }, h('svg', { width: 9, height: 9, viewBox: '0 0 9 9', 'aria-hidden': 'true', focusable: 'false' },
          h('path', { d: 'M1.5 4.5h6M4.5 1.5v6', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))))
    }

    /**
     * One slider with its custom numeric stepper on the right.
     * @param props - `value`, `min`, `max`, `step`, `unit`, `label`, `t`, and `onChange`.
     * @returns the slider row element tree.
     */
    function SliderRow(props) {
      const span = props.max - props.min
      const fill = span <= 0 ? 0 : Math.round(((props.value - props.min) / span) * 100)
      return h('div', { className: 'dsp-sliderRow' },
        h('input', {
          type: 'range',
          className: 'dsp-slider',
          min: props.min,
          max: props.max,
          step: props.step,
          value: props.value,
          'aria-label': props.label,
          style: { '--dsp-fill': fill + '%' },
          onChange: (event) => props.onChange(Number(event.target.value)),
        }),
        h(NumberField, {
          value: props.value,
          min: props.min,
          max: props.max,
          step: props.step,
          unit: props.unit,
          label: props.label,
          t: props.t,
          onChange: props.onChange,
        }))
    }

    /**
     * Anchored color panel: preset chips, a saturation/value board, a hue
     * slider, and a hex field. The panel is `position: fixed` and is placed
     * below its anchor, flipping above and clamping to the viewport so it can
     * never leave the screen; outside pointer-down and Escape close it.
     * @param props - locale reader, current color, anchor ref, and callbacks.
     * @returns the panel element tree.
     */
    function ColorPanel(props) {
      const t = props.t
      const panel = React.useRef(null)
      const board = React.useRef(null)
      const dragging = React.useRef(false)
      const state = React.useState(() => hexToHsv(props.value === null ? '#4d93f8' : props.value))
      const hsv = state[0]
      const setHsv = state[1]
      const textState = React.useState(props.value === null ? hsvToHex(hsv) : props.value)
      const hexText = textState[0]
      const setHexText = textState[1]
      const positionState = React.useState(null)
      const position = positionState[0]
      const setPosition = positionState[1]

      /** Adopt one HSV value and publish it as a hex color. @param next - HSV channels. @returns nothing. */
      const emit = (next) => {
        setHsv(next)
        const hex = hsvToHex(next)
        setHexText(hex)
        props.onChange(hex)
      }

      React.useEffect(() => {
        /** Place the panel against its anchor inside the viewport. @returns nothing. */
        const place = () => {
          const element = panel.current
          const anchor = props.anchorRef.current
          if (element === null || anchor === null) return
          const rect = anchor.getBoundingClientRect()
          const margin = 8
          const width = element.offsetWidth
          const height = element.offsetHeight
          const viewportWidth = window.innerWidth
          const viewportHeight = window.innerHeight
          let left = rect.left
          if (left + width > viewportWidth - margin) left = rect.right - width
          left = Math.max(margin, Math.min(left, Math.max(margin, viewportWidth - width - margin)))
          let top = rect.bottom + 6
          if (top + height > viewportHeight - margin) top = rect.top - height - 6
          top = Math.max(margin, Math.min(top, Math.max(margin, viewportHeight - height - margin)))
          setPosition({ left, top })
        }
        place()
        const frame = window.requestAnimationFrame(place)
        window.addEventListener('resize', place)
        window.addEventListener('scroll', place, true)
        /** Close on a pointer-down outside the panel and its anchor. @param event - pointer event. @returns nothing. */
        const onPointerDown = (event) => {
          const target = event.target
          if (panel.current !== null && panel.current.contains(target)) return
          if (props.anchorRef.current !== null && props.anchorRef.current.contains(target)) return
          props.onClose()
        }
        /** Close on Escape without also closing the settings dialog. @param event - key event. @returns nothing. */
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          props.onClose()
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          window.cancelAnimationFrame(frame)
          window.removeEventListener('resize', place)
          window.removeEventListener('scroll', place, true)
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown, true)
        }
      }, [])

      /** Pick saturation/value from a board pointer event. @param event - pointer event. @returns nothing. */
      const pickFromBoard = (event) => {
        const element = board.current
        if (element === null) return
        const rect = element.getBoundingClientRect()
        const saturation = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
        const value = 1 - Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
        emit({ h: hsv.h, s: saturation, v: value })
      }

      const panelTree = h('div', {
        ref: panel,
        className: 'dsp-colorPanel',
        role: 'group',
        'aria-label': t('colorPanelTitle'),
        style: position === null ? { visibility: 'hidden', left: 0, top: 0 } : { left: position.left, top: position.top },
      },
        h('div', { className: 'dsp-colorPanelHead' },
          h('span', { className: 'dsp-colorPanelTitle' }, t('colorPanelTitle')),
          h('button', {
            type: 'button',
            className: 'dsp-colorClose',
            'aria-label': t('colorClose'),
            onClick: props.onClose,
          }, h('span', { 'aria-hidden': 'true' }, '\u00d7'))),
        h('div', {
          ref: board,
          className: 'dsp-colorBoard',
          style: { backgroundColor: hsvToHex({ h: hsv.h, s: 1, v: 1 }) },
          onPointerDown: (event) => {
            event.preventDefault()
            dragging.current = true
            if (typeof event.currentTarget.setPointerCapture === 'function') {
              event.currentTarget.setPointerCapture(event.pointerId)
            }
            pickFromBoard(event)
          },
          onPointerMove: (event) => {
            if (dragging.current) pickFromBoard(event)
          },
          onPointerUp: () => {
            dragging.current = false
          },
          onPointerCancel: () => {
            dragging.current = false
          },
        },
          h('span', { className: 'dsp-colorBoardWhite', 'aria-hidden': 'true' }),
          h('span', { className: 'dsp-colorBoardBlack', 'aria-hidden': 'true' }),
          h('span', {
            className: 'dsp-colorCursor',
            'aria-hidden': 'true',
            style: {
              left: hsv.s * 100 + '%',
              top: (1 - hsv.v) * 100 + '%',
              backgroundColor: hsvToHex(hsv),
            },
          })),
        h('input', {
          type: 'range',
          className: 'dsp-hue',
          min: 0,
          max: 360,
          step: 1,
          value: Math.round(hsv.h),
          'aria-label': t('colorHue'),
          onChange: (event) => emit({ h: Number(event.target.value), s: hsv.s, v: hsv.v }),
        }),
        h('div', { className: 'dsp-colorPanelRow' },
          h('span', { className: 'dsp-colorPreview', style: { backgroundColor: hsvToHex(hsv) }, 'aria-hidden': 'true' }),
          h('input', {
            type: 'text',
            className: 'dsp-input dsp-colorHex',
            value: hexText,
            spellCheck: false,
            'aria-label': t('colorHex'),
            onChange: (event) => {
              const raw = event.target.value
              setHexText(raw)
              const rgb = hexToRgb(raw)
              if (rgb === null) return
              setHsv(rgbToHsv(rgb.r, rgb.g, rgb.b))
              props.onChange(rgbToHex(rgb.r, rgb.g, rgb.b))
            },
            onBlur: () => {
              const rgb = hexToRgb(hexText)
              if (rgb === null) setHexText(hsvToHex(hsv))
            },
          })),
        h('div', { className: 'dsp-colorPresets', role: 'group', 'aria-label': t('colorPresets') },
          COLOR_PRESETS.map(color => h('button', {
            key: color,
            type: 'button',
            className: 'dsp-colorPreset',
            style: { backgroundColor: color },
            'aria-label': color,
            title: color,
            onClick: () => emit(hexToHsv(color)),
          }))),
        h('button', { type: 'button', className: 'dsp-colorAutoLink', onClick: props.onReset }, t('colorAuto')))
      return renderOverlay(panelTree)
    }

    /**
     * One adjustable component row: fill color, opacity slider, and manual percentage.
     * @param props - component definition, current state, locale reader, and change callback.
     * @returns the component row element tree.
     */
    function ComponentRow(props) {
      const component = props.component
      const state = props.state
      const t = props.t
      const anchor = React.useRef(null)
      const pickerState = React.useState(false)
      const pickerOpen = pickerState[0]
      const setPickerOpen = pickerState[1]
      const initialColorState = React.useState('#808080')
      const initialColor = initialColorState[0]
      const setInitialColor = initialColorState[1]
      const label = t(component.label)
      const autoPressed = state.color === null
      /**
       * Open the color panel on the component's actual current color.
       * @returns nothing.
       */
      const openPicker = () => {
        if (pickerOpen) {
          setPickerOpen(false)
          return
        }
        setInitialColor(state.color !== null ? state.color : props.resolveColor(component.key))
        setPickerOpen(true)
      }
      const colorLocked = component.colorLocked === true
      const colorButton = colorLocked
        ? null
        : h('button', {
          type: 'button',
          className: autoPressed ? 'dsp-autoButton' : 'dsp-colorSwatch',
          style: autoPressed ? undefined : { backgroundColor: state.color },
          title: autoPressed ? t('colorLabel') : t('colorCustom'),
          'aria-label': autoPressed ? t('colorLabel') : t('colorCustom'),
          'aria-expanded': pickerOpen,
          onClick: openPicker,
        }, autoPressed ? t('colorLabel') : null)
      const autoReset = colorLocked || autoPressed
        ? null
        : h('button', {
          type: 'button',
          className: 'dsp-autoButton',
          'aria-pressed': false,
          title: t('colorAuto'),
          onClick: () => props.onChange({ color: null }),
        }, t('colorAuto'))
      return Row({
        title: label,
        desc: t(component.desc),
        control: h('div', { className: 'dsp-componentControl' },
          colorLocked ? null : h('span', { className: 'dsp-colorAnchor', ref: anchor },
            colorButton,
            pickerOpen
              ? h(ColorPanel, {
                t,
                value: initialColor,
                anchorRef: anchor,
                onChange: (hex) => props.onChange({ color: hex }),
                onClose: () => setPickerOpen(false),
                onReset: () => {
                  setPickerOpen(false)
                  props.onChange({ color: null })
                },
              })
              : null),
          autoReset,
          h(SliderRow, {
            value: state.opacity,
            min: 0,
            max: 100,
            step: 1,
            unit: '%',
            label,
            t,
            onChange: (value) => props.onChange({ opacity: value }),
          })),
      })
    }

    /**
     * The personalization settings page rendered inside the settings modal.
     * @param props - localized `t`, the shell's owner props, and the engine face.
     * @returns the section element tree.
     */
    function PersonalizationSection(props) {
      const t = typeof props.t === 'function' ? props.t : key => key
      const read = typeof props.read === 'function' ? props.read : defaultSettings
      const write = typeof props.write === 'function' ? props.write : () => true
      const resolveColor = typeof props.resolveColor === 'function' ? props.resolveColor : () => '#808080'
      const state = React.useState(read)
      const settings = state[0]
      const setSettings = state[1]
      const failed = React.useState(false)
      const saveFailed = failed[0]
      const setSaveFailed = failed[1]
      const errorState = React.useState(null)
      const imageError = errorState[0]
      const setImageError = errorState[1]
      const busyState = React.useState(false)
      const busy = busyState[0]
      const setBusy = busyState[1]
      const fileInput = React.useRef(null)
      const importInput = React.useRef(null)
      const importErrorState = React.useState(null)
      const importError = importErrorState[0]
      const setImportError = importErrorState[1]
      const importDoneState = React.useState(false)
      const importDone = importDoneState[0]
      const setImportDone = importDoneState[1]

      /**
       * Persist one candidate preference and re-read the engine's state.
       * @param next - complete candidate preference.
       * @returns nothing.
       */
      function commit(next) {
        const ok = write(next)
        setSettings(read())
        setSaveFailed(!ok)
      }

      /**
       * Change one background field.
       * @param patch - background fields to replace.
       * @returns nothing.
       */
      function patchBackground(patch) {
        const next = cloneSettings(settings)
        next.background = Object.assign({}, next.background, patch)
        commit(next)
      }

      /**
       * Change one component's color and/or opacity.
       * @param key - component key.
       * @param patch - fields to replace.
       * @returns nothing.
       */
      function patchComponent(key, patch) {
        const next = cloneSettings(settings)
        next.components[key] = Object.assign({}, next.components[key], patch)
        commit(next)
      }

      /**
       * Switch the background source.
       * @param kind - background kind.
       * @returns nothing.
       */
      function chooseKind(kind) {
        const next = cloneSettings(settings)
        next.background.kind = kind
        commit(next)
      }

      /**
       * Remove the uploaded background image and return to the theme background.
       * @returns nothing.
       */
      function removeImage() {
        setImageError(null)
        patchBackground({ kind: 'none', image: null })
      }

      /**
       * Decode the picked file and use it as the background image.
       * @param event - change event of the hidden file input.
       * @returns nothing; the asynchronous failure is reported in the row.
       */
      function pickImage(event) {
        const input = event.target
        const file = input.files === null || input.files === undefined ? null : input.files[0]
        input.value = ''
        if (file === null || file === undefined) return
        setImageError(null)
        setBusy(true)
        readImageFile(file).then((dataUrl) => {
          setBusy(false)
          if (dataUrl === null) {
            setImageError(t('imageTooLarge'))
            return
          }
          patchBackground({ kind: 'image', image: dataUrl })
        }, () => {
          setBusy(false)
          setImageError(t('imageReadFailed'))
        })
      }

      const switchControl = h('button', {
        type: 'button',
        role: 'switch',
        className: 'dsp-switch',
        'aria-checked': settings.enabled,
        'aria-label': t('enabled'),
        onClick: () => {
          const next = cloneSettings(settings)
          next.enabled = !next.enabled
          commit(next)
        },
      }, h('span', { className: 'dsp-switchThumb' }))

      const kindControl = h('div', { className: 'dsp-segmented', role: 'group', 'aria-label': t('kind') },
        BACKGROUND_KINDS.map(kind => h('button', {
          key: kind,
          type: 'button',
          className: 'dsp-segment',
          'aria-pressed': settings.background.kind === kind,
          onClick: () => chooseKind(kind),
        }, t(KIND_LABEL_KEYS[kind]))))

      const backgroundRows = []
      backgroundRows.push(h(Row, { key: 'kind', stacked: true, title: t('kind'), desc: t('kindDesc'), control: kindControl }))
      if (settings.background.kind === 'image') {
        const imageControls = h('div', { className: 'dsp-imageControls' },
          h('input', {
            ref: fileInput,
            type: 'file',
            accept: 'image/*',
            className: 'dsp-fileInput',
            tabIndex: -1,
            onChange: pickImage,
          }),
          h('button', {
            type: 'button',
            className: 'dsp-button dsp-outline',
            disabled: busy,
            onClick: () => {
              if (fileInput.current !== null) fileInput.current.click()
            },
          }, busy ? t('imageReading') : t('chooseImage')),
          settings.background.image !== null
            ? h('button', {
              type: 'button',
              className: 'dsp-button dsp-outline',
              onClick: removeImage,
            }, t('imageRemove'))
            : null,
          settings.background.image !== null
            ? h('span', { className: 'dsp-hintText', role: 'status' }, t('imageReady'))
            : null)
        backgroundRows.push(h(Row, { key: 'image', stacked: true, title: t('image'), desc: t('imageDesc'), control: imageControls }))
        if (imageError !== null) backgroundRows.push(h('p', { key: 'image-error', className: 'dsp-error', role: 'alert' }, imageError))
        backgroundRows.push(h(Row, {
          key: 'dim',
          title: t('dim'),
          desc: t('dimDesc'),
          control: h(SliderRow, {
            value: Math.round(settings.background.dim * 100),
            min: 0,
            max: 85,
            step: 5,
            unit: '%',
            label: t('dim'),
            t,
            onChange: value => patchBackground({ dim: value / 100 }),
          }),
        }))
        backgroundRows.push(h(Row, {
          key: 'blur',
          title: t('blur'),
          desc: t('blurDesc'),
          control: h(SliderRow, {
            value: settings.background.blur,
            min: 0,
            max: 24,
            step: 2,
            unit: 'px',
            label: t('blur'),
            t,
            onChange: value => patchBackground({ blur: value }),
          }),
        }))
      }

      const componentGroups = COMPONENT_GROUPS.map(group => h('section', {
        key: group.id,
        className: 'dsp-group',
        'aria-label': t(group.label),
      },
        h('h3', { className: 'dsp-groupHead' }, t(group.label)),
        h('div', { className: 'dsp-rows' },
          COMPONENTS.filter(component => component.group === group.id).map(component => h(ComponentRow, {
            key: component.key,
            component,
            state: settings.components[component.key],
            t,
            resolveColor,
            onChange: patch => patchComponent(component.key, patch),
          })))))

      const resetAll = () => {
        setImageError(null)
        setImportError(null)
        setImportDone(false)
        commit(defaultSettings())
      }

      /** Apply the recommended opacity preset to every component. @returns nothing. */
      const applyRecommended = () => {
        const next = cloneSettings(settings)
        for (const component of COMPONENTS) {
          const opacity = RECOMMENDED_OPACITY[component.key]
          if (typeof opacity === 'number') next.components[component.key].opacity = opacity
        }
        commit(next)
      }

      /** Download the current parameters as a JSON file. @returns nothing. */
      const exportParams = () => {
        try {
          const blob = new Blob([JSON.stringify(read(), null, 2)], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const anchor = document.createElement('a')
          anchor.href = url
          anchor.download = 'dsh-personalization-settings.json'
          document.body.appendChild(anchor)
          anchor.click()
          anchor.remove()
          window.setTimeout(() => URL.revokeObjectURL(url), 0)
        } catch (error) {
          setImportError(t('exportFailed'))
        }
      }

      /**
       * Apply parameters from a selected JSON file.
       * @param event - change event of the hidden file input.
       * @returns nothing.
       */
      const importParams = (event) => {
        const input = event.target
        const file = input.files === null || input.files === undefined ? null : input.files[0]
        input.value = ''
        if (file === null || file === undefined) return
        setImportError(null)
        setImportDone(false)
        file.text().then(text => {
          let parsed
          try {
            parsed = JSON.parse(text)
          } catch (error) {
            setImportError(t('importFailed'))
            return
          }
          if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
            setImportError(t('importFailed'))
            return
          }
          commit(parsed)
          setImportDone(true)
        }, () => setImportError(t('importFailed')))
      }

      const quickControl = h('div', { className: 'dsp-control' },
        h('button', { type: 'button', className: 'dsp-button dsp-outline', onClick: resetAll }, t('reset')),
        h('button', { type: 'button', className: 'dsp-button dsp-outline', onClick: applyRecommended }, t('recommend')))
      const paramsControl = h('div', { className: 'dsp-control' },
        h('input', {
          ref: importInput,
          type: 'file',
          accept: '.json,application/json',
          className: 'dsp-fileInput',
          tabIndex: -1,
          onChange: importParams,
        }),
        h('button', { type: 'button', className: 'dsp-button dsp-outline', onClick: exportParams }, t('exportParams')),
        h('button', {
          type: 'button',
          className: 'dsp-button dsp-outline',
          onClick: () => {
            if (importInput.current !== null) importInput.current.click()
          },
        }, t('importParams')))

      return h('div', { className: 'dsp-section' },
        h('h2', { className: 'dsp-title' }, t('title')),
        h('p', { className: 'dsp-intro' }, t('intro')),
        saveFailed ? h('p', { className: 'dsp-error', role: 'alert' }, t('storageFailed')) : null,
        h('section', { className: 'dsp-group', 'aria-label': t('groupGeneral') },
          h('h3', { className: 'dsp-groupHead' }, t('groupGeneral')),
          h('div', { className: 'dsp-rows' },
            h(Row, { key: 'enabled', title: t('enabled'), desc: t('enabledDesc'), control: switchControl }))),
        h('section', { className: 'dsp-group', 'aria-label': t('groupBackground') },
          h('h3', { className: 'dsp-groupHead' }, t('groupBackground')),
          h('div', { className: 'dsp-rows' }, backgroundRows)),
        ...componentGroups,
        h('section', { className: 'dsp-group', 'aria-label': t('groupReset') },
          h('h3', { className: 'dsp-groupHead' }, t('groupReset')),
          h('div', { className: 'dsp-rows' },
            h(Row, { key: 'quick', title: t('resetQuick'), desc: t('resetQuickDesc'), control: quickControl }))),
        h('section', { className: 'dsp-group', 'aria-label': t('groupParams') },
          h('h3', { className: 'dsp-groupHead' }, t('groupParams')),
          h('div', { className: 'dsp-rows' },
            h(Row, { key: 'params', title: t('params'), desc: t('paramsDesc'), control: paramsControl }),
            importError !== null ? h('p', { key: 'import-error', className: 'dsp-error', role: 'alert' }, importError) : null,
            importDone ? h('p', { key: 'import-done', className: 'dsp-hintText', role: 'status' }, t('importDone')) : null)),
        h('section', { className: 'dsp-group', 'aria-label': t('plusGroup') },
          h('h3', { className: 'dsp-groupHead' }, t('plusGroup')),
          h('div', { className: 'dsp-rows' },
            h(Row, {
              key: 'plus-todo',
              title: t('plusTodo'),
              desc: plusPresent('dsh-todo') ? t('plusTodoLinked') : t('plusTodoMissing'),
              control: plusPresent('dsh-todo')
                ? undefined
                : h('button', {
                  type: 'button',
                  className: 'dsp-button dsp-outline',
                  onClick: () => plusOpenInstallHint('dsh-todo', {
                    zh: '「个性化」的联动列表需要「待办」插件。',
                    en: 'The Personalization companion list needs the To-do plugin.',
                  }),
                }, t('plusInstall')),
            }),
            h(Row, {
              key: 'plus-quick-actions',
              title: t('plusQuickActions'),
              desc: plusPresent('dsh-quick-actions') ? t('plusQuickActionsLinked') : t('plusQuickActionsMissing'),
              control: plusPresent('dsh-quick-actions')
                ? undefined
                : h('button', {
                  type: 'button',
                  className: 'dsp-button dsp-outline',
                  onClick: () => plusOpenInstallHint('dsh-quick-actions', {
                    zh: '「个性化」的联动列表需要「快捷方式」插件。',
                    en: 'The Personalization companion list needs the Quick Actions plugin.',
                  }),
                }, t('plusInstall')),
            }),
            h(Row, {
              key: 'plus-motion',
              title: t('plusMotion'),
              desc: plusPresent('dsh-modal-motion') ? t('plusMotionLinked') : t('plusMotionMissing'),
              control: plusPresent('dsh-modal-motion')
                ? undefined
                : h('button', {
                  type: 'button',
                  className: 'dsp-button dsp-outline',
                  onClick: () => plusOpenInstallHint('dsh-modal-motion', {
                    zh: '「界面统一动效」需要「动效增强」插件。',
                    en: 'Unified interface motion requires the Motion plugin.',
                  }),
                }, t('plusInstall')),
            }))))
    }

    /**
     * Navigation icon for the personalization settings section.
     * @param props - shell-supplied `size` and `active`.
     * @returns the icon element.
     */
    function PersonalizationIcon(props) {
      const size = typeof props.size === 'number' ? props.size : 16
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block' },
      },
        h('rect', { x: 1.9, y: 2.8, width: 12.2, height: 10.4, rx: 2.6, stroke: 'currentColor', strokeWidth: 1.3 }),
        h('circle', { cx: 6.2, cy: 6.3, r: 1.25, fill: 'currentColor' }),
        h('path', {
          d: 'M3 11.6l3.2-2.7 2 1.7 1.8-1.4 3 2.2',
          stroke: 'currentColor',
          strokeWidth: 1.3,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }))
    }

    // -------------------------------------------------------------- locales

    /** English dictionary. */
    const EN = {
      nav: 'Personalization',
      title: 'Personalization',
      intro: 'Customize the page background, and the fill color and opacity of each interface component. Settings stay on this device.',
      groupGeneral: 'General',
      groupBackground: 'Background',
      groupLayout: 'Layout and sidebar',
      groupSurfaces: 'Surfaces and panels',
      groupContent: 'Conversation content',
      groupFloat: 'Menus and overlays',
      groupComposer: 'Composer',
      groupReset: 'Reset',
      enabled: 'Enable personalization',
      enabledDesc: 'Turning this off restores the default DSH appearance; your saved settings are kept.',
      kind: 'Background type',
      kindDesc: 'Use the theme background, or an image of your own.',
      kindNone: 'Default',
      kindImage: 'Image',
      image: 'Background image',
      imageDesc: 'Upload a local image as the background. It is stored on this device.',
      chooseImage: 'Upload image',
      imageReading: 'Processing image…',
      imageReady: 'A local image is set. Upload another to replace it.',
      imageRemove: 'Remove image',
      imageReadFailed: 'This image could not be read. Try another file.',
      imageTooLarge: 'This image is too large to save. Choose a smaller image.',
      dim: 'Background dimming',
      dimDesc: 'Darken the background to keep text easy to read.',
      blur: 'Background blur',
      blurDesc: 'Soften the details of the image background.',
      colorAuto: 'Restore default',
      colorCustom: 'Pick a color',
      colorLabel: 'Color',
      colorPanelTitle: 'Pick a color',
      colorClose: 'Close',
      colorHue: 'Hue',
      colorHex: 'Hex color',
      colorPresets: 'Preset colors',
      numberDecrease: 'Decrease',
      numberIncrease: 'Increase',
      compFrame: 'App background',
      compFrameDesc: 'The base surface of the app frame, the conversation area, and other regions that inherit the base fill.',
      compSidebar: 'Left sidebar',
      compSidebarDesc: 'The left sidebar column, the window title bar area on Windows, and the trajectory ledger header.',
      compSelectedItem: 'Selected navigation and options',
      compSelectedItemDesc: 'The active row in the settings navigation and the chosen option in question and choice lists.',
      compHover: 'Hover and selected highlight',
      compHoverDesc: 'The shared hover and pressed fill used by buttons, menu items, list rows, and the selected session row.',
      compPanels: 'Cards and panels',
      compPanelsDesc: 'Raised card surfaces: tool and action cards, subagent frames, trajectory tables, the browser address bar, and right-sidebar guide entries.',
      compDialogs: 'Dialogs and preview panes',
      compDialogsDesc: 'The settings dialog and other modal dialogs, floating right-sidebar panels, and file overlays.',
      compNested: 'Inputs and nested controls',
      compNestedDesc: 'Nested fields and controls: settings inputs, segmented-control indicators, and inline editors.',
      compGrouped: 'Selectors and grouped blocks',
      compGroupedDesc: 'Selectors and grouped blocks: model, permission, workspace, and theme selectors, workflow headers, and key badges.',
      compSettingsCard: 'Settings cards',
      compSettingsCardDesc: 'Card containers inside settings pages (models, account, plugins, and agent presets).',
      compRightSidebar: 'Right sidebar',
      compRightSidebarDesc: 'The right sidebar panels: file tree, browser, terminal screen, and the empty tab host fill.',
      compTabActive: 'Active tab',
      compTabActiveDesc: 'The selected tab in the right sidebar.',
      compUserBubble: 'Your message bubble',
      compUserBubbleDesc: 'The background of prompts you send.',
      compCodeBlock: 'Code blocks',
      compCodeBlockDesc: 'Fenced code blocks and their title bar.',
      compInlineCode: 'Inline code',
      compInlineCodeDesc: 'Monospaced snippets inside running text.',
      compDiffAdded: 'Diff added lines',
      compDiffAddedDesc: 'New lines in code and file diffs, including their gutter.',
      compDiffDeleted: 'Diff removed lines',
      compDiffDeletedDesc: 'Removed lines in code and file diffs, including their gutter.',
      compChanges: 'Changed-files summary',
      compChangesDesc: 'The per-turn changed-files card in the conversation, including its header row.',
      compDocumentPreview: 'Document preview',
      compDocumentPreviewDesc: 'The preview surface for PDF and text files in the right sidebar.',
      compTurnTrigger: 'Turn process button',
      compTurnTriggerDesc: 'The pill that folds one turn’s intermediate steps.',
      compDeliverablesCard: 'Deliverables card',
      compDeliverablesCardDesc: 'The finished-file cards listed at the end of a turn.',
      compPlanCard: 'Plan card',
      compPlanCardDesc: 'The plan card shown while plan mode is active.',
      compScheduleCard: 'Scheduled task card',
      compScheduleCardDesc: 'Task cards in the scheduled tasks list.',
      compMenu: 'Menus and popovers',
      compMenuDesc: 'Context menus, dropdowns, and the model picker.',
      compTooltip: 'Tooltips',
      compTooltipDesc: 'Hover hints.',
      compToast: 'Notifications',
      compToastDesc: 'Transient notices and toasts.',
      compMask: 'Dialog backdrop',
      compMaskDesc: 'The dimming layer behind dialogs and the mobile sidebar drawer.',
      compComposer: 'Message input',
      compComposerDesc: 'The composer card where you type.',
      compComposerToolbar: 'Composer buttons',
      compComposerToolbarDesc: 'Floating buttons and controls around the composer.',
      resetQuick: 'Quick actions',
      resetQuickDesc: 'Restore the default appearance, or apply the recommended opacity.',
      reset: 'Restore defaults',
      recommend: 'Recommended opacity',
      groupParams: 'Parameters',
      params: 'Export and import',
      paramsDesc: 'Export the current personalization parameters to a JSON file, or import them from one.',
      exportParams: 'Export parameters',
      importParams: 'Import parameters',
      importFailed: 'Could not import: this file is not a valid personalization JSON.',
      exportFailed: 'Could not export the parameters.',
      importDone: 'Parameters imported.',
      storageFailed: 'The change could not be saved to local storage (it may be full or disabled), so it was reverted.',
      plusGroup: 'Plugin links',
      plusInstall: 'Install…',
      plusTodo: 'To-do',
      plusQuickActions: 'Quick Actions',
      plusMotion: 'Motion',
      plusTodoLinked: 'Linked — the To-do panel is available.',
      plusTodoMissing: 'Not installed — install it to enable the To-do panel.',
      plusQuickActionsLinked: 'Linked — quick actions are available.',
      plusQuickActionsMissing: 'Not installed — install it to enable quick actions.',
      plusMotionLinked: 'Linked — interface motion is unified.',
      plusMotionMissing: 'Not installed — install it to enable unified interface motion.',
    }

    /** Simplified Chinese dictionary. */
    const ZH = {
      nav: '个性化',
      title: '个性化',
      intro: '自定义页面背景，并逐项调整各界面组件的填充色与不透明度。设置保存在本设备上。',
      groupGeneral: '通用',
      groupBackground: '背景',
      groupLayout: '布局与侧边栏',
      groupSurfaces: '表面与面板',
      groupContent: '会话内容',
      groupFloat: '菜单与浮层',
      groupComposer: '输入区',
      groupReset: '重置',
      enabled: '启用个性化',
      enabledDesc: '关闭后立即恢复 DSH 默认外观，已保存的设置会保留。',
      kind: '背景类型',
      kindDesc: '使用主题背景，或自定义图片背景。',
      kindNone: '默认',
      kindImage: '图片',
      image: '背景图片',
      imageDesc: '上传本地图片作为背景，图片保存在本设备上。',
      chooseImage: '上传图片',
      imageReading: '正在处理图片…',
      imageReady: '已设置本地图片，可重新上传替换。',
      imageRemove: '移除图片',
      imageReadFailed: '无法读取这张图片，请换一张。',
      imageTooLarge: '图片太大，无法保存。请换一张更小的图片。',
      dim: '背景遮罩',
      dimDesc: '调暗背景，让文字更容易阅读。',
      blur: '背景模糊',
      blurDesc: '柔化图片背景的细节。',
      colorAuto: '恢复默认',
      colorCustom: '选择颜色',
      colorLabel: '颜色',
      colorPanelTitle: '选择颜色',
      colorClose: '关闭',
      colorHue: '色相',
      colorHex: '十六进制颜色',
      colorPresets: '预设颜色',
      numberDecrease: '减小',
      numberIncrease: '增大',
      compFrame: '应用背景',
      compFrameDesc: '应用主框架、会话区域，以及其他沿用主底色的区域。',
      compSidebar: '左侧边栏',
      compSidebarDesc: '左侧边栏列、Windows 下的窗口标题栏区域，以及轨迹（Trajectory）表格的表头。',
      compSelectedItem: '导航与选项选中项',
      compSelectedItemDesc: '设置面板左侧导航的当前项，以及选择题、列表中被选中的选项。',
      compHover: '悬停与选中高亮',
      compHoverDesc: '全界面共享的悬停与按下高亮（按钮、菜单项、列表行），以及侧边栏中选中的会话行。',
      compPanels: '卡片与面板',
      compPanelsDesc: '一级抬升表面：工具与操作卡片、子代理框架、轨迹表格、浏览器地址栏、右侧边栏引导卡片等。',
      compDialogs: '对话框与预览面板',
      compDialogsDesc: '设置对话框与其他模态弹窗、右侧边栏的浮动面板、文件浮层等。',
      compNested: '输入与嵌套控件',
      compNestedDesc: '嵌套的输入框与控件：设置项输入框、分段控件指示块、行内编辑器等。',
      compGrouped: '选择器与分组块',
      compGroupedDesc: '选择器与分组块：模型、权限、工作区与主题选择器、工作流标题、快捷键键帽等。',
      compSettingsCard: '设置卡片',
      compSettingsCardDesc: '设置页内部的卡片容器（模型、账户、插件、智能体预设等）。',
      compRightSidebar: '右侧边栏',
      compRightSidebarDesc: '右侧边栏内容：文件树、浏览器、终端屏幕，以及空面板的底色。',
      compTabActive: '激活标签页',
      compTabActiveDesc: '右侧边栏中当前选中的标签页。',
      compUserBubble: '用户消息气泡',
      compUserBubbleDesc: '你发送的消息的背景色。',
      compCodeBlock: '代码块',
      compCodeBlockDesc: '围栏代码块及其标题栏的底色。',
      compInlineCode: '行内代码',
      compInlineCodeDesc: '正文中行内代码片段的底色。',
      compDiffAdded: '差异新增行',
      compDiffAddedDesc: '代码与文件差异中新增的行及其行号栏。',
      compDiffDeleted: '差异删除行',
      compDiffDeletedDesc: '代码与文件差异中删除的行及其行号栏。',
      compChanges: '代码修改总览',
      compChangesDesc: '每个回合结束时展示的“改动文件”卡片，包含其表头行。',
      compDocumentPreview: '文档预览',
      compDocumentPreviewDesc: '右侧边栏中 PDF 与文本文件的预览内容区。',
      compTurnTrigger: '回合过程按钮',
      compTurnTriggerDesc: '对话中折叠单轮中间过程的“本轮过程”按钮。',
      compDeliverablesCard: '交付文件卡片',
      compDeliverablesCardDesc: '回合结束时列出的已完成文件卡片。',
      compPlanCard: '计划卡片',
      compPlanCardDesc: '计划模式激活时显示的计划卡片。',
      compScheduleCard: '定时任务卡片',
      compScheduleCardDesc: '定时任务列表中的任务卡片。',
      compMenu: '菜单与弹出面板',
      compMenuDesc: '右键菜单、下拉选择与模型选择面板。',
      compTooltip: '悬浮提示',
      compTooltipDesc: '悬停时出现的提示气泡。',
      compToast: '通知提示',
      compToastDesc: '短暂出现的通知与提示条。',
      compMask: '弹窗遮罩',
      compMaskDesc: '对话框背后的变暗层，以及移动端侧边栏抽屉的遮罩。',
      compComposer: '输入框',
      compComposerDesc: '输入消息的输入卡片。',
      compComposerToolbar: '输入框按钮',
      compComposerToolbarDesc: '输入框周围的浮动按钮与控件。',
      resetQuick: '快捷操作',
      resetQuickDesc: '一键恢复默认外观，或套用推荐的不透明度。',
      reset: '恢复默认',
      recommend: '推荐透明度',
      groupParams: '参数',
      params: '导出与导入',
      paramsDesc: '把当前个性化参数导出为 JSON 文件，或从 JSON 文件导入。',
      exportParams: '导出参数',
      importParams: '导入参数',
      importFailed: '无法导入：文件不是有效的个性化参数 JSON。',
      exportFailed: '无法导出参数。',
      importDone: '已导入参数。',
      storageFailed: '修改未能保存到本机存储（可能已满或被禁用），刚才的修改已撤销。',
      plusGroup: '插件联动',
      plusInstall: '安装…',
      plusTodo: '待办',
      plusQuickActions: '快捷方式',
      plusMotion: '动效增强',
      plusTodoLinked: '已联动，待办面板可用。',
      plusTodoMissing: '未安装，安装后可启用待办面板。',
      plusQuickActionsLinked: '已联动，快捷操作可用。',
      plusQuickActionsMissing: '未安装，安装后可启用快捷操作。',
      plusMotionLinked: '已联动，界面动效已统一。',
      plusMotionMissing: '未安装，安装后可启用统一界面动效。',
    }

    // -------------------------------------------------------------- plugin

    /**
     * Mount the appearance engine and the settings page.
     * @param ctx - browser Cordis context.
     * @returns nothing.
     */
    function apply(ctx) {
      plusInit(ctx, PLUGIN_ID, PLUGIN_VERSION)
      const t = ctx.locale.bind(LOCALE_NS)
      ctx.effect(() => ctx.locale.register(LOCALE_NS, { zh: ZH, en: EN }), 'dsh-personalization: dictionaries')
      ctx.effect(installStylesheet, 'dsh-personalization: stylesheet')
      const dynamicStyle = createDynamicStyle()
      ctx.effect(() => () => {
        dynamicStyle.remove()
      }, 'dsh-personalization: dynamic stylesheet')
      const engine = createEngine(ctx, dynamicStyle)
      ctx.effect(() => {
        engine.apply()
        return () => {
          engine.dispose()
        }
      }, 'dsh-personalization: appearance engine')
      ctx.effect(() => {
        const onStorage = event => {
          if (event.key !== null && event.key !== STORAGE_KEY && event.key !== IMAGE_KEY) return
          engine.reload()
        }
        window.addEventListener('storage', onStorage)
        return () => {
          window.removeEventListener('storage', onStorage)
        }
      }, 'dsh-personalization: cross-window sync')
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: SECTION_ID,
        order: 5,
        label: () => t('nav'),
        locale: LOCALE_NS,
        inject: () => ({
          read: () => engine.get(),
          write: next => engine.update(next),
          resolveColor: key => engine.resolveColor(key),
        }),
      }, PersonalizationSection))
      ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
        name: 'settings.section.icon',
        id: SECTION_ID,
      }, PersonalizationIcon))
    }

    exports.name = PLUGIN_ID
    exports.inject = ['slots', 'locale', 'theme']
    exports.apply = apply
    return module.exports
  },
})
