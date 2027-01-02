// 파일 용도: 클라이언트 viewer shell 전용 CSS module을 조립한다.
#include "ingress/product_ui_css.h"

#include <string>

namespace ingress {

std::string ClientShellCss() {
    return R"CSS(  <style>
    :root {
      color-scheme: light dark;
      --bg: var(--color-bg);
      --panel: var(--color-surface-raised);
      --panel-soft: var(--color-surface-muted);
      --line: var(--color-border);
      --text: var(--color-text);
      --muted: var(--color-text-muted);
      --accent: var(--color-primary);
      --accent-soft: var(--color-primary-weak-bg);
      --warn: var(--color-warning);
      --warn-soft: var(--color-warning-bg);
      --bad: var(--color-danger);
      --bad-soft: var(--color-danger-bg);
      font-family: var(--font-ui);
    }
    body { margin: 0; background: var(--bg); color: var(--text); }
    main { max-width: 1440px; margin: 0 auto; padding: 18px 14px 40px; display: grid; gap: 16px; }
    h1, h2, h3 { margin: 0; }
    h1 { font-size: var(--font-size-xl); }
    h2 { font-size: var(--font-size-lg); }
    h3 { font-size: 16px; }
    p { margin: 0; color: var(--muted); line-height: var(--line-height-base); }
    header.app-chrome {
      display: grid;
      gap: var(--space-2);
      align-items: stretch;
    }
    header.app-chrome .app-header-top {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, max-content);
      width: 100%;
      align-items: center;
      gap: var(--space-3);
    }
    header.app-chrome .image-nav-tabs {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(98px, 1fr));
      width: 100%;
      min-width: 0;
      gap: 6px;
    }
    .client-image-nav-tabs {
      flex: 1 1 320px;
      min-width: min(320px, 100%);
      grid-template-columns: repeat(2, minmax(104px, 1fr));
    }
    body.client-shell header.app-chrome .app-header-top {
      grid-template-columns: minmax(0, 1fr) minmax(0, max-content);
      align-items: center;
    }
    body.client-shell .account-menu {
      max-width: min(42vw, 430px);
      min-height: 44px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      justify-content: flex-end;
      gap: 10px;
      padding: 0;
    }
    body.client-shell .account-identity {
      display: flex;
      flex: 0 0 auto;
    }
    body.client-shell .account-copy {
      display: none;
    }
    body.client-shell .language-control {
      min-width: 64px;
    }
    body.client-shell .account-menu-top {
      min-width: 0;
      overflow: hidden;
      justify-content: flex-end;
      gap: 12px;
    }
    body.client-shell .account-controls {
      flex: 0 0 auto;
      flex-wrap: nowrap;
      gap: 10px;
    }
    body.client-shell .account-menu > form > button {
      min-width: 52px;
      padding: 5px 7px;
    }
    body.client-shell .language-select {
      padding: 4px 5px;
      font-size: 11px;
    }
    body.client-shell .theme-toggle {
      width: 30px;
      min-width: 30px;
      min-height: 30px;
      height: 30px;
    }
    a.nav { min-height: 36px; display: inline-flex; align-items: center; border-radius: 6px; padding: 0 12px; background: var(--panel-soft); color: var(--text); text-decoration: none; font-weight: 900; }
    a.nav.active { background: var(--color-primary); color: var(--color-on-primary); }
    .workspace { display: grid; grid-template-columns: minmax(260px, 360px) minmax(0, 1fr); gap: 14px; align-items: start; }
    .panel { display: grid; gap: 12px; padding: 16px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); }
    .views { display: grid; gap: 10px; }
    .view { width: 100%; text-align: left; display: grid; gap: 8px; border: 1px solid var(--line); border-radius: 8px; padding: 12px; background: var(--bg); color: var(--text); cursor: pointer; }
    .view h3,
    .view .meta {
      justify-self: start;
      text-align: left;
    }
    .view.active { border-color: var(--accent); box-shadow: 0 0 0 2px var(--color-selection-ring); }
    .meta { display: flex; gap: 6px; flex-wrap: wrap; }
    .chip { padding: 5px 8px; border-radius: 999px; background: var(--accent-soft); color: var(--color-primary-weak-text); font-size: 12px; font-weight: 900; }
    .chip.warn { background: var(--warn-soft); color: var(--warn); }
    .chip.bad { background: var(--bad-soft); color: var(--bad); }
    .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
    .metric { min-height: 76px; display: grid; align-content: center; gap: 4px; border: 1px solid var(--line); border-radius: 8px; padding: 12px; background: var(--bg); }
    .metric span { color: var(--muted); font-size: 12px; font-weight: 800; }
    .metric strong { font-size: 20px; }
    .client-field-summary .metric strong {
      font-size: 17px;
      overflow-wrap: anywhere;
    }
    .client-safe-status-summary {
      min-width: 0;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 12px;
      background: var(--panel-soft);
    }
    .client-safe-status-summary h3 {
      font-size: 15px;
    }
    .client-incident-banner {
      display: grid;
      grid-template-columns: minmax(0, 0.42fr) minmax(0, 1fr);
      gap: 10px;
      align-items: center;
      border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--line));
      border-radius: 8px;
      padding: 10px;
      background: var(--bg);
    }
    .client-incident-banner.warn {
      border-color: color-mix(in srgb, var(--warn) 54%, var(--line));
      background: var(--warn-soft);
    }
    .client-incident-banner.bad {
      border-color: color-mix(in srgb, var(--bad) 54%, var(--line));
      background: var(--bad-soft);
    }
    .client-incident-banner.info {
      border-color: color-mix(in srgb, var(--accent) 40%, var(--line));
    }
    .client-incident-banner span {
      display: block;
      color: var(--muted);
      font-size: 12px;
      font-weight: 850;
    }
    .client-incident-banner strong,
    .client-incident-banner p {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .client-incident-banner strong {
      font-size: 18px;
    }
    .client-status-evidence .metric {
      min-height: 66px;
    }
    .client-status-evidence .metric strong {
      font-size: 16px;
      overflow-wrap: anywhere;
    }
    .client-dashboard-compare {
      min-width: 0;
    }
    .client-compare-toolbar {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      align-items: end;
    }
    .client-compare-toolbar label {
      display: grid;
      gap: 4px;
      min-width: min(180px, 100%);
      color: var(--muted);
      font-size: 12px;
      font-weight: 850;
    }
    .client-preset-config {
      display: grid;
      gap: 8px;
      min-width: 0;
      padding: 10px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--bg);
    }
    .client-preset-config summary {
      cursor: pointer;
      font-weight: 900;
    }
    .client-preset-config textarea {
      width: 100%;
      min-height: 120px;
      box-sizing: border-box;
      resize: vertical;
      font-family: var(--font-mono);
      font-size: 12px;
      line-height: 1.45;
    }
    .client-compare-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
      gap: 10px;
    }
    .client-compare-card {
      display: grid;
      gap: 8px;
      min-width: 0;
      padding: 12px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--bg);
    }
    .client-compare-card.warn { border-color: color-mix(in srgb, var(--warn) 52%, var(--line)); }
    .client-compare-card.bad { border-color: color-mix(in srgb, var(--bad) 52%, var(--line)); }
    .client-compare-head {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
      gap: 8px;
    }
    .client-compare-head .chip {
      justify-self: start;
    }
    .client-compare-head strong,
    .client-compare-card p {
      overflow-wrap: break-word;
      word-break: normal;
    }
    .client-compare-preset {
      margin: 0;
      color: var(--text);
      font-size: 13px;
      font-weight: 850;
    }
    .client-compare-metrics {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
      color: var(--muted);
      font-size: 12px;
      font-weight: 800;
    }
    .client-compare-metrics span {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .client-loading-state {
      min-height: 220px;
      display: grid;
      align-content: center;
    }
    .events { display: grid; gap: 8px; }
    .event { display: grid; gap: 5px; border-top: 1px solid var(--line); padding-top: 10px; }
    .event:first-child { border-top: 0; padding-top: 0; }
    button { min-height: 38px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-bg-elevated); color: var(--color-text); padding: 0 14px; font-weight: 850; cursor: pointer; }
    .refresh-icon-button { width: 40px; min-width: 40px; min-height: 40px; height: 40px; display: inline-grid; place-items: center; padding: 0; border-radius: 999px; font-size: 0; }
    .refresh-icon { width: 20px; height: 20px; display: block; }
    button:hover { background: var(--color-surface-hover); border-color: var(--color-border-strong); }
    .ghost { background: var(--color-bg-elevated); color: var(--color-text); }
    .empty { min-height: 80px; display: grid; align-content: center; gap: 8px; }
    .toolbar { display: flex; gap: 8px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
    .client-copy-actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .client-copy-actions button { min-height: 32px; padding: 0 10px; font-size: 12px; }
    :where(html:has(body:not([data-vms-react-live]))) .tile { min-height: 280px; display: grid; grid-template-rows: auto minmax(140px, 1fr) auto; gap: 10px; border: 1px solid var(--line); border-radius: 8px; padding: 10px; background: var(--bg); }
    :where(html:has(body:not([data-vms-react-live]))) .tile.selected { border-color: var(--accent); box-shadow: 0 0 0 2px var(--color-selection-ring); }
    :where(html:has(body:not([data-vms-react-live]))) .tile:focus-visible { outline: 3px solid var(--color-focus-ring); outline-offset: 2px; border-color: var(--accent); }
    .icon-button {
      width: 38px;
      min-width: 38px;
      height: 38px;
      min-height: 38px;
      display: inline-grid;
      place-items: center;
      padding: 0;
      border-radius: 999px;
      font-size: 15px;
      line-height: 1;
    }
    .icon-button[disabled] { opacity: 0.48; cursor: not-allowed; }
    select { width: 100%; min-height: 36px; border-radius: 6px; border: 1px solid var(--line); background: var(--panel); color: var(--text); padding: 0 8px; font: inherit; font-weight: 700; }
    :root[data-theme="dark"] {
      --bg: var(--color-bg);
      --panel: var(--color-surface-raised);
      --panel-soft: var(--color-surface-muted);
      --line: var(--color-border);
      --text: var(--color-text);
      --muted: var(--color-text-muted);
      --accent-soft: var(--color-primary-weak-bg);
      --warn-soft: var(--color-warning-bg);
      --bad-soft: var(--color-danger-bg);
    }
    :root[data-theme="dark"] .chip { color: var(--color-primary-weak-text); }
    :root[data-theme="dark"] .chip.warn { color: var(--color-warning); }
    :root[data-theme="dark"] .chip.bad { color: var(--color-danger); }
    :root[data-theme="dark"] a.nav.active { background: var(--color-primary); color: var(--color-on-primary); }
    body.client-shell {
      --bg: var(--color-bg);
      --panel: var(--color-surface-raised);
      --panel-soft: var(--color-surface-muted);
      --line: var(--color-border);
      --text: var(--color-text);
      --muted: var(--color-text-muted);
      --accent: var(--color-info);
      --accent-soft: color-mix(in srgb, var(--accent) 14%, var(--color-surface-raised));
      background: var(--bg);
      color: var(--text);
    }
    body.client-shell main.product-page {
      width: 100%;
      max-width: none;
      padding: 0;
      gap: 0;
    }
    body.client-shell .product-page > .workspace {
      width: 100%;
      margin: 0;
    }
    body.client-shell header.app-chrome {
      position: sticky;
      top: 0;
      z-index: 80;
      min-height: 60px;
      padding: 0 22px;
      border-width: 0 0 1px;
      border-radius: 0;
      background: color-mix(in srgb, var(--panel) 97%, transparent);
      box-shadow: 0 1px 0 color-mix(in srgb, var(--line) 70%, transparent);
      overflow: visible;
    }
    body.client-shell header.app-chrome .app-header-top {
      grid-template-columns: minmax(0, 1fr) minmax(0, max-content);
      min-height: 60px;
      align-items: center;
      gap: 14px;
    }
    body.client-shell .app-nav-cluster {
      min-width: 0;
      grid-template-columns: minmax(220px, max-content) minmax(0, 1fr);
      gap: 16px;
    }
    body.client-shell .brand-copy {
      max-width: min(42vw, 520px);
    }
    body.client-shell .client-image-nav-tabs {
      width: auto;
      min-width: 0;
      grid-template-columns: none;
      grid-auto-flow: column;
      grid-auto-columns: minmax(118px, 132px);
      overflow-x: auto;
      scrollbar-width: none;
    }
    body.client-shell .client-image-nav-tabs::-webkit-scrollbar {
      display: none;
    }
    body.client-shell .account-menu {
      max-width: min(42vw, 430px);
      min-height: 44px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      padding: 0;
      border: 0;
      background: transparent;
    }
    body.client-shell #detail.panel {
      width: 100%;
      min-height: calc(100vh - 60px);
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
    }
    body.client-shell .client-channel-dock {
      position: sticky;
      top: 76px;
      min-width: 0;
      align-self: start;
      max-height: calc(100vh - 92px);
      overflow: auto;
      border-radius: 8px;
      background: var(--panel);
    }
    body.client-shell .client-dashboard-shell {
      min-width: 0;
      display: grid;
      gap: 14px;
    }
    body.client-shell .client-dashboard-head,
    body.client-shell .client-dashboard-shell > .summary,
    body.client-shell .client-dashboard-shell > .events {
      min-width: 0;
      padding: 16px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--panel);
      box-shadow: var(--shadow-sm);
    }
    body.client-shell .client-dashboard-head {
      align-items: start;
      gap: 12px;
    }
    body.client-shell .client-dashboard-head h2 {
      font-size: 20px;
      line-height: 1.1;
    }
    body.client-shell .client-dashboard-head .meta,
    body.client-shell .client-copy-actions {
      justify-content: flex-end;
    }
    body.client-shell .client-dashboard-shell .summary {
      grid-template-columns: repeat(auto-fit, minmax(164px, 1fr));
    }
    body.client-shell .client-viewer-workspace,
    body.client-shell .client-viewer-dock,
    body.client-shell .client-viewer-detail,
    body.client-shell .client-viewer-dashboard,
    body.client-shell .client-viewer-events  {
      min-width: 0;
    }
    body.client-shell .client-viewer-workspace {
      align-items: start;
    }
    body.client-shell .client-preview-redaction-strip {
      grid-column: 1 / -1;
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      min-width: 0;
      padding: 8px 10px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--panel-soft);
    }
    body.client-shell .client-redaction-review-chip {
      flex: 0 0 auto;
    }
    body.client-shell .client-redaction-review-copy {
      min-width: 0;
      color: var(--muted);
      font-size: 12px;
      font-weight: 850;
      overflow-wrap: anywhere;
    }
    body.client-shell .client-viewer-detail {
      overflow: clip;
    }
    body.client-shell .client-viewer-dashboard,
    body.client-shell .client-viewer-events {
      display: grid;
      gap: 14px;
    }
    body.client-shell .client-events-head,
    body.client-shell .client-viewer-event-feed {
      min-width: 0;
      padding: 16px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--panel);
      box-shadow: var(--shadow-sm);
    }
    body.client-shell .client-viewer-events > .meta {
      min-width: 0;
      padding: 12px 16px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--panel);
    }
    :where(html:has(body:not([data-vms-react-live]))) body.client-shell #liveAllStop {
      position: absolute;
      top: calc(100% + 178px);
      right: 0;
      z-index: 55;
      min-width: 190px;
      border-color: color-mix(in srgb, var(--color-danger) 64%, var(--color-border));
      background: var(--color-danger-weak-bg);
      color: var(--color-danger);
      box-shadow: var(--shadow-md);
    }
    :where(html:has(body:not([data-vms-react-live]))) body.client-shell .tile {
      position: relative;
      min-height: 0;
      aspect-ratio: 16 / 9;
      display: block;
      padding: 0;
      border-radius: 8px;
      overflow: hidden;
      background: var(--color-media-bg);
      border: 1px solid var(--line);
      box-shadow: 0 1px 2px color-mix(in srgb, var(--color-code-bg) 8%, transparent);
    }
    :where(html:has(body:not([data-vms-react-live]))) body.client-shell .tile.selected {
      border-color: var(--accent);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 35%, transparent);
    }
    @media (max-width: 860px) {
      body.client-shell header.app-chrome .app-header-top {
        grid-template-columns: 1fr;
        gap: var(--space-3);
      }
      body.client-shell .app-nav-cluster {
        grid-template-columns: 1fr;
        gap: 8px;
      }
      body.client-shell .brand-copy {
        max-width: 100%;
      }
      body.client-shell header.app-chrome .image-nav-tabs,
      body.client-shell header.app-chrome .client-image-nav-tabs {
        grid-column: 1 / -1;
        width: 100%;
        min-width: 0;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        grid-auto-flow: row;
        grid-auto-columns: auto;
        justify-content: stretch;
      }
      body.client-shell header.app-chrome .image-nav {
        width: 100%;
        min-width: 0;
      }
      body.client-shell .account-menu {
        width: 100%;
        max-width: 100%;
        grid-template-columns: 1fr;
        justify-content: space-between;
        align-items: start;
        gap: 8px;
      }
      body.client-shell .account-menu-top,
      body.client-shell .account-controls {
        flex-wrap: wrap;
        justify-content: flex-start;
        overflow: visible;
      }
      body.client-shell .account-menu > form {
        justify-self: start;
      }
    }
    @media (max-width: 430px) {
      body.client-shell main {
        padding: 20px 10px 36px;
      }
      body.client-shell .account-menu {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: stretch;
      }
      body.client-shell .account-menu-top {
        min-width: 0;
      }
      body.client-shell .account-controls {
        flex-wrap: wrap;
      }
      body.client-shell .account-menu > form {
        align-self: center;
      }
    }
    @media (max-width: 780px) {
      .workspace { grid-template-columns: 1fr; }
      :where(html:has(body:not([data-vms-react-live]))) body.client-shell .tile {
        min-height: 0;
        aspect-ratio: 16 / 9;
      }
      body.client-shell .client-channel-dock {
        position: static;
        max-height: none;
      }
      body.client-shell .client-dashboard-head {
        display: grid;
        grid-template-columns: 1fr;
        align-items: start;
      }
      body.client-shell .client-dashboard-head .meta,
      body.client-shell .client-dashboard-head .client-copy-actions {
        width: 100%;
        justify-content: flex-start;
      }
      body.client-shell .client-dashboard-head .client-copy-actions button {
        min-width: 0;
      }
      body.client-shell .client-events-head {
        display: grid;
        grid-template-columns: 1fr;
        gap: 12px;
      }
      body.client-shell .client-events-head .meta,
      body.client-shell .client-events-head .client-copy-actions {
        justify-content: flex-start;
      }
    }
    @media (max-width: 560px) {
      body.client-shell .client-viewer-workspace,
      body.client-shell .client-viewer-dashboard,
      body.client-shell .client-viewer-events {
        gap: 10px;
      }
      :where(html:has(body:not([data-vms-react-live]))) body.client-shell #liveAllStop {
        right: auto;
        left: 0;
        min-width: min(190px, calc(100vw - 20px));
        max-width: calc(100vw - 20px);
      }
    }
    @media (max-width: 340px) {
      :where(html:has(body:not([data-vms-react-live]))) body.client-shell .tile {
        aspect-ratio: auto;
        min-height: 176px;
      }
    }
    @media (max-width: 560px) {
      .client-compare-head,
      .client-compare-metrics {
        grid-template-columns: 1fr;
      }
      .client-incident-banner {
        grid-template-columns: 1fr;
      }
    }
  </style>
)CSS";
}

}  // namespace ingress
