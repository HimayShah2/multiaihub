// ═══════════════════════════════════════════════════════════════
// Gemini Usage Monitor – content.js
// ═══════════════════════════════════════════════════════════════

// ── 1. Constants & State ─────────────────────────────────────
let displayDiv = null;   // Floating panel DOM
let currentView = 'main';
let isCollapsed = false;

let settings = {
    colorMode: 'dark',
    theme: null,
    backgroundStyle: null,
    isCollapsed: false,
    uiScale: 1.0,
    miniMode: false,
    hideWeekly: false,
    use24Hour: false
};

let lastData = {
    pct5h: null, pct7d: null, resetTime5h: null, resetTime7d: null
};

const WARNING_THRESHOLD  = 70;  // Used >= 70% -> yellow
const CRITICAL_THRESHOLD = 90;  // Used >= 90% -> red

// Width constants are content-box; padding and border add 26px to the rendered width.
const PANEL_WIDTH_PX        = 200;
const MINI_PANEL_WIDTH_PX   = 80;
const PANEL_PADDING_PX      = 12;
const PANEL_BORDER_PX       = 1;
const PANEL_INNER_WIDTH_PX  = PANEL_WIDTH_PX - PANEL_PADDING_PX * 2;  // 176, used to cap long failure text
const PANEL_DEFAULT_TOP_PX   = 130;  // Default distance from top on first show / reset
const PANEL_DEFAULT_RIGHT_PX = 44;   // Default distance from right edge, measured against the rendered width
const UI_SCALE_MIN = 0.7;
const UI_SCALE_MAX = 1.5;

let isResizing = false;  // While true, hover zoom / scale re-apply / keepOnScreen must not touch the transform

// ── 2. UI Settings (localStorage, synchronous) ──────────────
function loadPosition() {
    try {
        const saved = localStorage.getItem('geminiUsageMonitorPosition');
        return saved ? JSON.parse(saved) : null;
    } catch (e) { return null; }
}

function savePosition(top, left) {
    try {
        localStorage.setItem('geminiUsageMonitorPosition', JSON.stringify({ top, left }));
    } catch (e) {}
}

function getDefaultPosition() {
    // The width constants are content-box; the rendered element also carries padding and border.
    const renderedWidth = (settings.miniMode ? MINI_PANEL_WIDTH_PX : PANEL_WIDTH_PX)
                        + (PANEL_PADDING_PX + PANEL_BORDER_PX) * 2;
    return {
        top:  PANEL_DEFAULT_TOP_PX,
        left: Math.max(0, window.innerWidth - renderedWidth - PANEL_DEFAULT_RIGHT_PX)
    };
}

function loadSettings() {
    try {
        const saved = localStorage.getItem('geminiUsageMonitorSettings');
        if (saved) {
            settings = { ...settings, ...JSON.parse(saved) };
            isCollapsed = settings.isCollapsed;
        } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
            // First run: follow the system theme. Any saved settings lock it afterwards.
            settings.colorMode = 'light';
        }
    } catch (e) {}
    // Older installs only saved colorMode; preserve their choice on upgrade.
    if (!Object.hasOwn(THEMES, settings.theme)) {
        settings.theme = settings.colorMode === 'light' ? 'light' : 'dark';
    }
    if (!Object.hasOwn(BACKGROUND_STYLES, settings.backgroundStyle)) {
        settings.backgroundStyle = settings.theme === 'pixel' ? 'solid' : 'gradient';
    }
}

function saveSettings() {
    try {
        localStorage.setItem('geminiUsageMonitorSettings', JSON.stringify(settings));
    } catch (e) {}
}

// ── 3. Reset time formatters ─────────────────────────────────
// hourCycle 'h23' (not hour12:false) so midnight renders 00:xx, not 24:xx.
function formatClockTime(d) {
    return settings.use24Hour
        ? d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

function formatResetTime5h(sec) {
    if (!sec) return null;
    return 'Resets at ' + formatClockTime(new Date(sec * 1000));
}

function formatResetTime7d(sec) {
    if (!sec) return null;
    const d     = new Date(sec * 1000);
    const month = d.toLocaleString('en-US', { month: 'short' });
    const day   = d.getDate();
    return `Resets ${month} ${day} at ${formatClockTime(d)}`;
}

function formatCountdown(resetTimeSec) {
    if (!resetTimeSec) return null;
    const diffSec = Math.floor(resetTimeSec - Date.now() / 1000);
    if (diffSec <= 0) return 'Resetting soon...';
    const d = Math.floor(diffSec / 86400);
    const h = Math.floor((diffSec % 86400) / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    if (d > 0) return `${d}d ${h}h ${m}m remaining`;
    if (h > 0) return `${h}h ${m}m remaining`;
    return `${m}m remaining`;
}

// ── 4. Convert message data to display format ───────────────
function buildDisplayData(msg) {
    if (!msg || msg.ratio5h == null || msg.ratio7d == null) {
        return { pct5h: null, pct7d: null, resetTime5h: null, resetTime7d: null };
    }
    return {
        pct5h:       Math.round(msg.ratio5h * 100),
        pct7d:       Math.round(msg.ratio7d * 100),
        resetTime5h: msg.resetTime5h,
        resetTime7d: msg.resetTime7d
    };
}

// ── 5. Theme & Colors ────────────────────────────────────────
const THEMES = {
    light: {
        name: 'Light',
        dark: false, background: 'radial-gradient(ellipse at 0% 0%, #ffffff 0%, rgba(255,255,255,0) 65%), linear-gradient(135deg, #f4fbff 0%, #d6e9fb 48%, #c9d6f1 100%)',
        solid: '#edf1f6',
        texture: 'radial-gradient(circle, rgba(44,62,80,0.12) 0.6px, transparent 0.9px) 0 0 / 7px 7px, #edf1f6',
        border: '#999', radius: '8px', shadow: '0 4px 8px rgba(0,0,0,0.1)',
        font: 'Arial, sans-serif', accent: '#2980b9',
        control: 'rgba(255,255,255,0.2)', hover: 'rgba(255,255,255,0.6)',
        toggleOff: '#ccc', toggleOn: '#27ae60', track: 'rgba(0,0,0,0.1)',
        barHeight: '6px', barRadius: '3px',
        text: { title: '#2c3e50', section: '#34495e', label: '#5f6a6a', value: '#333', current: '#2980b9', weekly: '#e67e22', loading: '#7f8c8d' },
        quota: ['#27ae60', '#f39c12', '#e74c3c'],
        gradientText: { label: '#485866', current: '#245c8f', weekly: '#80520d', loading: '#485866' },
        gradientQuota: ['#24663a', '#80520d', '#a83232']
    },
    dark: {
        name: 'Dark',
        dark: true, background: 'radial-gradient(ellipse at 100% 0%, rgba(99,102,180,0.24) 0%, transparent 65%), linear-gradient(135deg, #101c2a 0%, #22354c 50%, #3b2c58 100%)',
        solid: '#22313f',
        texture: 'linear-gradient(rgba(189,207,224,0.045) 1px, transparent 1px) 0 0 / 10px 10px, linear-gradient(90deg, rgba(189,207,224,0.045) 1px, transparent 1px) 0 0 / 10px 10px, #22313f',
        border: '#444', radius: '8px', shadow: '0 4px 8px rgba(0,0,0,0.1)',
        font: 'Arial, sans-serif', accent: '#78bcea',
        control: 'rgba(255,255,255,0.1)', hover: 'rgba(255,255,255,0.3)',
        toggleOff: '#555', toggleOn: '#27ae60', track: 'rgba(255,255,255,0.1)',
        barHeight: '6px', barRadius: '3px',
        text: { title: '#ecf0f1', section: '#bdc3c7', label: '#95a5a6', value: '#ecf0f1', current: '#3498db', weekly: '#f39c12', loading: '#95a5a6' },
        quota: ['#27ae60', '#f39c12', '#e74c3c'],
        gradientText: { label: '#b0c1d0', current: '#78bcea', loading: '#b0c1d0' },
        gradientQuota: ['#77d79a', '#ffc76f', '#ff9696']
    },
    cozy: {
        name: 'Cozy',
        dark: false, background: 'radial-gradient(ellipse at 0% 0%, #fffaf0 0%, rgba(255,250,240,0) 65%), linear-gradient(135deg, #fff5df 0%, #f4ddbc 50%, #f1cbb4 100%)',
        solid: '#f9efdf',
        texture: 'repeating-linear-gradient(0deg, rgba(117,84,52,0.045) 0 1px, transparent 1px 4px), repeating-linear-gradient(90deg, rgba(117,84,52,0.025) 0 1px, transparent 1px 6px), #f9efdf',
        border: '#c4ac8d', radius: '14px', shadow: '0 5px 14px rgba(92,65,39,0.14)',
        font: 'Arial, sans-serif', accent: '#825533',
        control: 'rgba(255,255,255,0.5)', hover: 'rgba(255,255,255,0.85)',
        toggleOff: '#c4ac8d', toggleOn: '#825533', track: 'rgba(100,70,40,0.14)',
        barHeight: '8px', barRadius: '8px',
        text: { title: '#513c2d', section: '#65503d', label: '#75604c', value: '#513c2d', current: '#825533', weekly: '#8a5b12', loading: '#75604c' },
        quota: ['#27653d', '#8a5b12', '#ac3434'],
        gradientText: { label: '#684c39', current: '#744325', weekly: '#794c0e', loading: '#684c39' },
        gradientQuota: ['#235d35', '#794c0e', '#a32f30']
    },
    pixel: {
        name: 'Pixel',
        dark: true, background: 'radial-gradient(ellipse at 100% 0%, rgba(132,96,211,0.22) 0%, transparent 65%), linear-gradient(135deg, #111c38 0%, #29274f 48%, #42224f 100%)',
        solid: '#1b2030',
        texture: 'linear-gradient(rgba(169,186,255,0.07) 1px, transparent 1px) 0 0 / 8px 8px, linear-gradient(90deg, rgba(169,186,255,0.07) 1px, transparent 1px) 0 0 / 8px 8px, #1b2030',
        border: '#73829f', radius: '0px', shadow: '4px 4px 0 #101421',
        font: 'ui-monospace, Consolas, monospace', accent: '#a9baff',
        control: '#2b344a', hover: '#3b4864',
        toggleOff: '#56627c', toggleOn: '#5265a8', track: '#3b465f',
        barHeight: '8px', barRadius: '0px',
        text: { title: '#edf1ff', section: '#c7d1ed', label: '#adbada', value: '#edf1ff', current: '#a9baff', weekly: '#ffd276', loading: '#adbada' },
        quota: ['#77dc95', '#ffd276', '#ff8f93']
    },
    sage: {
        name: 'Sage',
        dark: false, background: 'radial-gradient(ellipse at 0% 0%, #fff9e8 0%, rgba(255,249,232,0) 65%), linear-gradient(135deg, #eff4dc 0%, #d4e5cd 50%, #b8d6bf 100%)',
        solid: '#e7f0e3',
        texture: 'radial-gradient(circle, rgba(53,87,60,0.09) 0.8px, transparent 1px) 0 0 / 8px 8px, #e7f0e3',
        border: '#91ad8c', radius: '10px', shadow: '0 4px 12px rgba(48,75,54,0.13)',
        font: 'Arial, sans-serif', accent: '#3c6548',
        control: 'rgba(255,255,255,0.45)', hover: 'rgba(255,255,255,0.8)',
        toggleOff: '#a5baa0', toggleOn: '#3c6548', track: 'rgba(48,75,54,0.14)',
        barHeight: '6px', barRadius: '4px',
        text: { title: '#304b36', section: '#3e5944', label: '#506650', value: '#304b36', current: '#3c6548', weekly: '#815313', loading: '#506650' },
        quota: ['#28613b', '#815313', '#a33232'],
        gradientText: { label: '#435a45', current: '#315a3c', weekly: '#75480f', loading: '#435a45' },
        gradientQuota: ['#245832', '#75480f', '#972e31']
    },
    lavender: {
        name: 'Lavender',
        dark: false, background: 'radial-gradient(ellipse at 0% 0%, #fff2f7 0%, rgba(255,242,247,0) 65%), linear-gradient(135deg, #f9e6f0 0%, #e9d9f2 48%, #d1c5ec 100%)',
        solid: '#f0e9f8',
        texture: 'repeating-linear-gradient(135deg, rgba(100,76,135,0.055) 0 1px, transparent 1px 7px), #f0e9f8',
        border: '#b3a1c9', radius: '10px', shadow: '0 4px 12px rgba(73,53,94,0.13)',
        font: 'Arial, sans-serif', accent: '#70508f',
        control: 'rgba(255,255,255,0.45)', hover: 'rgba(255,255,255,0.8)',
        toggleOff: '#bdafd0', toggleOn: '#70508f', track: 'rgba(73,53,94,0.14)',
        barHeight: '6px', barRadius: '4px',
        text: { title: '#49355e', section: '#5a456d', label: '#6b567a', value: '#49355e', current: '#70508f', weekly: '#855511', loading: '#6b567a' },
        quota: ['#2c6545', '#855511', '#a73448'],
        gradientText: { label: '#5b446d', current: '#624081', weekly: '#74470e', loading: '#5b446d' },
        gradientQuota: ['#245638', '#74470e', '#982b42']
    },
    ocean: {
        name: 'Ocean',
        dark: true, background: 'radial-gradient(ellipse at 100% 0%, rgba(74,174,185,0.22) 0%, transparent 65%), linear-gradient(135deg, #071f38 0%, #123f55 48%, #15575c 100%)',
        solid: '#15384b',
        texture: 'repeating-linear-gradient(0deg, rgba(133,207,224,0.055) 0 1px, transparent 1px 9px), #15384b',
        border: '#547e94', radius: '10px', shadow: '0 5px 12px rgba(8,24,35,0.22)',
        font: 'Arial, sans-serif', accent: '#a0def1',
        control: 'rgba(160,222,241,0.08)', hover: 'rgba(160,222,241,0.16)',
        toggleOff: '#47687b', toggleOn: '#31738c', track: 'rgba(189,224,239,0.16)',
        barHeight: '6px', barRadius: '4px',
        text: { title: '#e6f5fc', section: '#bddbe8', label: '#a3c4d4', value: '#e6f5fc', current: '#a0def1', weekly: '#ffd080', loading: '#a3c4d4' },
        quota: ['#84dfa6', '#ffd080', '#ff9c9c'],
        gradientText: { label: '#bbdce8', loading: '#bbdce8' },
        gradientQuota: ['#91e5b3', '#ffd58c', '#ffb9b5']
    },
    graphite: {
        name: 'Graphite',
        dark: true, background: 'radial-gradient(ellipse at 100% 0%, rgba(159,181,217,0.16) 0%, transparent 65%), linear-gradient(135deg, #17191d 0%, #303640 48%, #48566b 100%)',
        solid: '#292b30',
        texture: 'radial-gradient(circle, rgba(255,255,255,0.08) 0.6px, transparent 0.9px) 0 0 / 6px 6px, #292b30',
        border: '#626874', radius: '8px', shadow: '0 4px 10px rgba(0,0,0,0.18)',
        font: 'Arial, sans-serif', accent: '#bec9df',
        control: 'rgba(255,255,255,0.07)', hover: 'rgba(255,255,255,0.14)',
        toggleOff: '#5b6069', toggleOn: '#627086', track: 'rgba(255,255,255,0.12)',
        barHeight: '6px', barRadius: '4px',
        text: { title: '#f0f1f3', section: '#d0d3d8', label: '#b1b6bf', value: '#f0f1f3', current: '#c6d2ee', weekly: '#f1ca83', loading: '#b1b6bf' },
        quota: ['#86dba0', '#f1ca83', '#ffa0a0'],
        gradientText: { section: '#dbe1eb', label: '#cbd4e1', current: '#d6e2fb', weekly: '#ffda98', loading: '#cbd4e1' },
        gradientQuota: ['#a3e7b3', '#ffda98', '#ffc0c0']
    }
};

const BACKGROUND_STYLES = { solid: 'Solid', gradient: 'Gradient', texture: 'Texture' };

function getTheme() {
    return Object.hasOwn(THEMES, settings.theme) ? THEMES[settings.theme] : THEMES.dark;
}

function getThemeBackground(theme = getTheme(), style = settings.backgroundStyle) {
    if (style === 'solid') return theme.solid;
    if (style === 'texture') return theme.texture;
    return theme.background;
}

function getOriginalStyles() {
    const theme = getTheme();
    return {
        background: getThemeBackground(theme), color: theme.text.value,
        border: `1px solid ${theme.border}`, borderRadius: theme.radius,
        boxShadow: theme.shadow, fontFamily: theme.font
    };
}

function getTextColors() {
    const theme = getTheme();
    return settings.backgroundStyle === 'gradient' && theme.gradientText
        ? { ...theme.text, ...theme.gradientText }
        : theme.text;
}

function getQuotaColors(theme = getTheme()) {
    return settings.backgroundStyle === 'gradient' && theme.gradientQuota
        ? theme.gradientQuota
        : theme.quota;
}

function getQuotaColor(usedPercent) {
    const colors = getQuotaColors();
    if (usedPercent >= CRITICAL_THRESHOLD) return { color: colors[2] };
    if (usedPercent >= WARNING_THRESHOLD)  return { color: colors[1] };
    return { color: colors[0] };
}

// ── 6. Progress Bar ──────────────────────────────────────────
function createProgressBar(percentage, colorInfo, width = '100%') {
    const theme = getTheme();
    // Mask the entire track so segments stay aligned at any fill percentage.
    const segments = settings.theme === 'pixel'
        ? '-webkit-mask-image: repeating-linear-gradient(to right, #000 0 6px, transparent 6px 8px);'
        : '';
    return `
        <div style="width: ${width}; height: ${theme.barHeight}; background: ${theme.track}; border-radius: ${theme.barRadius}; overflow: hidden; margin-top: 4px; ${segments}">
            <div style="width: ${Math.max(0, Math.min(100, percentage))}%; height: 100%; background: ${colorInfo.color}; border-radius: ${theme.barRadius}; transition: width 0.3s ease;"></div>
        </div>
    `;
}

// ── 7. Draggable ─────────────────────────────────────────────
function makeDraggable(element) {
    let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
    let isDragging = false;

    element.onmousedown = dragMouseDown;

    function dragMouseDown(e) {
        if (e.target.closest('.no-drag')) return;
        e.preventDefault();
        isDragging = true;

        if (element.style.right && element.style.right !== 'auto') {
            const rect = element.getBoundingClientRect();
            element.style.left = rect.left + "px";
            element.style.right = "auto";
        }

        pos3 = e.clientX;
        pos4 = e.clientY;
        document.onmouseup = closeDragElement;
        document.onmousemove = elementDrag;
    }

    function elementDrag(e) {
        if (!isDragging) return;
        e.preventDefault();
        pos1 = pos3 - e.clientX;
        pos2 = pos4 - e.clientY;
        pos3 = e.clientX;
        pos4 = e.clientY;

        let newTop  = element.offsetTop - pos2;
        let newLeft = element.offsetLeft - pos1;

        const currentScale   = settings.uiScale || 1.0;
        const elementWidth   = element.offsetWidth;
        const elementHeight  = element.offsetHeight;
        const windowWidth    = window.innerWidth;
        const windowHeight   = window.innerHeight;
        const scaledWidth    = elementWidth * currentScale;
        const scaledHeight   = elementHeight * currentScale;
        const overflowX      = (scaledWidth - elementWidth) / 2;
        const overflowY      = (scaledHeight - elementHeight) / 2;

        if (newLeft - overflowX < 0)               newLeft = overflowX;
        if (newLeft + elementWidth + overflowX > windowWidth)  newLeft = windowWidth - elementWidth - overflowX;
        if (newTop - overflowY < 0)                newTop = overflowY;
        if (newTop + elementHeight + overflowY > windowHeight) newTop = windowHeight - elementHeight - overflowY;

        element.style.top  = Math.round(newTop) + "px";
        element.style.left = Math.round(newLeft) + "px";
    }

    function closeDragElement() {
        if (isDragging) {
            savePosition(parseInt(element.style.top) || 0, parseInt(element.style.left) || 0);
        }
        isDragging = false;
        document.onmouseup = null;
        document.onmousemove = null;
    }
}

// ── 8. UI Components ─────────────────────────────────────────
function toggleCollapse() {
    isCollapsed = !isCollapsed;
    settings.isCollapsed = isCollapsed;
    saveSettings();
    updateDisplay(lastData);
}

function createCollapseButton(mini = false) {
    const button = document.createElement('div');
    const colors = getTextColors();
    const cfg = mini
        ? { offset: '2px', size: '14px', font: '11px' }
        : { offset: '6px', size: '16px', font: '12px' };
    button.className = 'no-drag';
    button.style.cssText = `
        position: absolute; top: ${cfg.offset}; left: ${cfg.offset};
        width: ${cfg.size}; height: ${cfg.size}; cursor: pointer;
        display: flex; align-items: center; justify-content: center;
        font-size: ${cfg.font}; color: ${colors.label}; opacity: 0.7;
        transition: opacity 0.2s ease;
        background: ${getTheme().control}; border-radius: 3px;
    `;
    button.innerHTML = isCollapsed ? '+' : '−';
    button.title = isCollapsed ? 'Expand' : 'Collapse';
    button.onmouseenter = () => button.style.opacity = '1';
    button.onmouseleave = () => button.style.opacity = '0.7';
    button.onclick = (e) => { e.stopPropagation(); toggleCollapse(); };
    return button;
}

function createSettingsButton(mini = false) {
    const button = document.createElement('div');
    const colors = getTextColors();
    const cfg = mini
        ? { offset: '2px', size: '14px', font: '9px',  baseOpacity: '0.5', rotate: false }
        : { offset: '6px', size: '18px', font: '11px', baseOpacity: '0.7', rotate: true  };

    button.className = 'no-drag';
    button.style.cssText = `
        position: absolute; top: ${cfg.offset}; right: ${cfg.offset};
        width: ${cfg.size}; height: ${cfg.size}; border-radius: 50%; cursor: pointer;
        display: flex; align-items: center; justify-content: center;
        font-size: ${cfg.font}; color: ${colors.label}; opacity: ${cfg.baseOpacity};
        transition: all 0.2s ease;
        background: ${getTheme().control};
    `;
    button.innerHTML = '⚙';
    button.title = 'Settings';
    button.onmouseenter = () => {
        button.style.opacity = '1';
        if (cfg.rotate) button.style.transform = 'rotate(45deg)';
    };
    button.onmouseleave = () => {
        button.style.opacity = cfg.baseOpacity;
        if (cfg.rotate) button.style.transform = 'rotate(0deg)';
    };
    button.onclick = (e) => { e.stopPropagation(); showSettings(); };
    return button;
}

function createToggle(checked, onChange) {
    const toggle = document.createElement('div');
    toggle.className = 'no-drag';
    toggle.style.cssText = `
        width: 36px; height: 18px;
        background: ${checked ? getTheme().toggleOn : getTheme().toggleOff};
        border-radius: 9px; position: relative; cursor: pointer;
        transition: background 0.2s ease;
    `;
    const handle = document.createElement('div');
    handle.style.cssText = `
        width: 14px; height: 14px; background: white; border-radius: 50%;
        position: absolute; top: 2px; left: ${checked ? '20px' : '2px'};
        transition: left 0.2s ease; box-shadow: 0 1px 3px rgba(0,0,0,0.3);
    `;
    toggle.appendChild(handle);

    let isUpdating = false;
    toggle.onclick = () => {
        if (isUpdating) return;
        isUpdating = true;
        const newChecked = !checked;
        toggle.style.background = newChecked ? getTheme().toggleOn : getTheme().toggleOff;
        handle.style.left = newChecked ? '20px' : '2px';
        checked = newChecked;
        onChange(newChecked);
        setTimeout(() => { isUpdating = false; }, 100);
    };
    return toggle;
}

function createThemePicker() {
    const container = document.createElement('div');
    container.className = 'no-drag';
    container.setAttribute('role', 'group');
    container.setAttribute('aria-labelledby', 'gemini-theme-label');
    container.style.cssText = 'display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;';
    for (const [id, theme] of Object.entries(THEMES)) {
        const selected = settings.theme === id;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'no-drag gemini-theme-card';
        button.dataset.theme = id;
        button.setAttribute('aria-pressed', String(selected));
        button.style.cssText = `
            position: relative; box-sizing: border-box; width: 100%; min-width: 0; margin: 0;
            padding: 8px; border: 2px solid ${selected ? getTheme().accent : theme.border};
            border-radius: ${id === 'pixel' ? '0' : '7px'}; background: ${getThemeBackground(theme)};
            color: ${theme.text.title}; font: 11px ${theme.font}; line-height: 1.4;
            text-align: left; cursor: pointer;
            box-shadow: ${selected ? `0 0 0 1px ${getTheme().accent}` : 'none'};
        `;
        const name = document.createElement('span');
        name.style.cssText = 'display: block; padding-right: 12px; overflow-wrap: anywhere;';
        name.textContent = theme.name;
        button.appendChild(name);
        const preview = document.createElement('span');
        preview.setAttribute('aria-hidden', 'true');
        preview.style.cssText = 'display: block; margin-top: 6px;';
        preview.innerHTML = `
            <span style="display: block; width: 45%; height: 3px; margin-bottom: 5px; background: ${theme.text.label}; border-radius: ${theme.barRadius};"></span>
            <span style="display: block; height: 5px; background: ${theme.track}; border-radius: ${theme.barRadius}; overflow: hidden;
                ${id === 'pixel' ? '-webkit-mask-image: repeating-linear-gradient(to right, #000 0 4px, transparent 4px 6px);' : ''}">
                <span style="display: block; width: 62%; height: 100%; background: ${getQuotaColors(theme)[0]}; border-radius: ${theme.barRadius};"></span>
            </span>
        `;
        button.appendChild(preview);
        if (selected) {
            const check = document.createElement('span');
            check.textContent = '✓';
            check.setAttribute('aria-hidden', 'true');
            check.style.cssText = 'position: absolute; top: 5px; right: 6px; font-size: 12px;';
            button.appendChild(check);
        }
        button.onclick = () => {
            const scrollTop = displayDiv.querySelector('#theme-options').scrollTop;
            settings.theme = id;
            settings.colorMode = theme.dark ? 'dark' : 'light';
            saveSettings();
            updateDisplay(lastData);
            displayDiv.querySelector('#theme-options').scrollTop = scrollTop;
            displayDiv.querySelector(`.gemini-theme-card[data-theme="${id}"]`).focus({ preventScroll: true });
        };
        container.appendChild(button);
    }
    return container;
}

function createBackgroundPicker() {
    const container = document.createElement('div');
    container.className = 'no-drag';
    container.setAttribute('role', 'group');
    container.setAttribute('aria-labelledby', 'gemini-background-label');
    container.style.cssText = 'display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px;';
    const theme = getTheme();
    for (const [id, label] of Object.entries(BACKGROUND_STYLES)) {
        const selected = settings.backgroundStyle === id;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'no-drag gemini-background-card';
        button.dataset.background = id;
        button.setAttribute('aria-pressed', String(selected));
        button.style.cssText = `
            box-sizing: border-box; width: 100%; min-width: 0; margin: 0; padding: 5px;
            border: 2px solid ${selected ? theme.accent : theme.border};
            border-radius: ${settings.theme === 'pixel' ? '0' : '5px'};
            background: ${theme.control}; color: ${theme.text.title};
            font: 10px Arial, sans-serif; line-height: 1.4; text-align: center; cursor: pointer;
            box-shadow: ${selected ? `0 0 0 1px ${theme.accent}` : 'none'};
        `;
        const preview = document.createElement('span');
        preview.setAttribute('aria-hidden', 'true');
        preview.style.cssText = `display: block; height: 24px; margin-bottom: 5px; border: 1px solid ${theme.border}; border-radius: ${settings.theme === 'pixel' ? '0' : '3px'}; background: ${getThemeBackground(theme, id)};`;
        button.appendChild(preview);
        button.appendChild(document.createTextNode(label));
        button.onclick = () => {
            const scrollTop = displayDiv.querySelector('#theme-options').scrollTop;
            settings.backgroundStyle = id;
            saveSettings();
            updateDisplay(lastData);
            displayDiv.querySelector('#theme-options').scrollTop = scrollTop;
            displayDiv.querySelector(`.gemini-background-card[data-background="${id}"]`).focus({ preventScroll: true });
        };
        container.appendChild(button);
    }
    return container;
}

// Drag-to-resize. Smoothness rules: during the drag touch ONLY the transform
// (no re-render, no transition; isResizing suppresses hover/keepOnScreen).
function createResizeHandle() {
    const handle = document.createElement('div');
    const colors = getTextColors();
    handle.className = 'no-drag';
    // Hit area larger than the visible grip — easier to grab at small scales.
    handle.style.cssText = `
        position: absolute; right: 0; bottom: 0;
        width: 22px; height: 22px; cursor: nwse-resize;
    `;
    // Two 2px diagonal lines. Stops must fit within the corner-to-hypotenuse
    // span (18/√2 ≈ 12.7px) or the outermost line gets sliced thin.
    const grip = document.createElement('div');
    grip.style.cssText = `
        position: absolute; right: 2px; bottom: 2px;
        width: 18px; height: 18px; opacity: 0.5;
        transition: opacity 0.2s ease; pointer-events: none;
        background: linear-gradient(-45deg,
            transparent 4px, ${colors.label} 4px, ${colors.label} 6px,
            transparent 6px, transparent 8px,
            ${colors.label} 8px, ${colors.label} 10px,
            transparent 10px);
    `;
    handle.appendChild(grip);
    handle.title = 'Drag to resize';
    handle.onmouseenter = () => grip.style.opacity = '1';
    handle.onmouseleave = () => grip.style.opacity = '0.55';
    handle.onmousedown = startResize;
    return handle;
}

function startResize(e) {
    if (!displayDiv) return;
    e.preventDefault();
    e.stopPropagation();
    isResizing = true;

    const startX     = e.clientX;
    const startY     = e.clientY;
    const startScale = settings.uiScale || 1.0;
    const baseW      = displayDiv.offsetWidth;
    const baseH      = displayDiv.offsetHeight;

    // Pin the top-left corner (origin swap + left/top compensation) so the
    // handle tracks the cursor 1:1.
    displayDiv.style.transition      = 'none';
    displayDiv.style.left            = (displayDiv.offsetLeft - baseW * (startScale - 1) / 2) + 'px';
    displayDiv.style.top             = (displayDiv.offsetTop  - baseH * (startScale - 1) / 2) + 'px';
    displayDiv.style.transformOrigin = '0 0';
    displayDiv.style.transform       = `scale(${startScale})`;

    function onMove(ev) {
        let s = startScale + ((ev.clientX - startX) / baseW + (ev.clientY - startY) / baseH) / 2;
        s = Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, s));
        settings.uiScale = s;
        displayDiv.style.transform = `scale(${s})`;
    }

    function onUp() {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        // Swap back to center origin with the reverse compensation, then persist.
        const s = settings.uiScale;
        displayDiv.style.left            = Math.round(parseFloat(displayDiv.style.left) + baseW * (s - 1) / 2) + 'px';
        displayDiv.style.top             = Math.round(parseFloat(displayDiv.style.top)  + baseH * (s - 1) / 2) + 'px';
        displayDiv.style.transformOrigin = 'center center';
        displayDiv.style.transition      = 'transform 0.2s ease, opacity 0.3s ease';
        isResizing = false;
        saveSettings();
        savePosition(parseInt(displayDiv.style.top) || 0, parseInt(displayDiv.style.left) || 0);
        keepOnScreen();
    }

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
}

function applyCurrentUIScale() {
    if (displayDiv && !isResizing) {
        displayDiv.style.transformOrigin = 'center center';
        displayDiv.style.transform = `scale(${settings.uiScale})`;
    }
}

// ── 9. Display Creation & Management ─────────────────────────
// Only the main view shrinks; Settings/Theme/About always need full width, including
// in Mini Mode. A fixed-position element with `left` set can only grow to
// `viewport - left`, so if this returns the mini width while Settings is open,
// a right-docked panel gets squeezed into a tall narrow column instead of
// overflowing (min-width is what lets it overflow, and the right-edge anchoring
// in updateDisplay then pulls it back on screen).
// Both createDisplay and updateDisplay set the width, so they must agree —
// if they disagree the panel changes width on its first render.
function currentPanelWidth() {
    const compact = currentView === 'main' && (settings.miniMode || isCollapsed);
    return compact ? MINI_PANEL_WIDTH_PX : PANEL_WIDTH_PX;
}

function createDisplay() {
    if (!displayDiv) {
        displayDiv = document.createElement("div");
        displayDiv.id = "gemini-usage-monitor";

        const styles = getOriginalStyles();
        displayDiv.style.position    = "fixed";
        Object.assign(displayDiv.style, styles);
        displayDiv.style.padding     = PANEL_PADDING_PX + "px";
        displayDiv.style.zIndex      = "10000";
        displayDiv.style.cursor      = "move";
        displayDiv.style.transition  = "transform 0.2s ease, opacity 0.3s ease";
        displayDiv.style.minWidth    = currentPanelWidth() + "px";

        const savedPosition = loadPosition();
        if (savedPosition) {
            displayDiv.style.top   = savedPosition.top + "px";
            displayDiv.style.left  = savedPosition.left + "px";
            displayDiv.style.right = "auto";
        } else {
            const { top, left } = getDefaultPosition();
            displayDiv.style.top   = top + "px";
            displayDiv.style.left  = left + "px";
            displayDiv.style.right = "auto";
        }

        displayDiv.onmouseover = () => {
            if (isResizing) return;
            const hoverScale = (settings.uiScale || 1.0) * 1.05;
            displayDiv.style.transform = `scale(${hoverScale})`;
            displayDiv.style.transformOrigin = 'center';
        };
        displayDiv.onmouseout = () => applyCurrentUIScale();

        if (document.body) {
            document.body.appendChild(displayDiv);
            makeDraggable(displayDiv);
            applyCurrentUIScale();
        }
    }
}

// Clamp the panel into the viewport (a position saved on a larger viewport can
// strand it off-screen). Display-only — never writes the saved position.
function keepOnScreen() {
    if (!displayDiv || isResizing) return;
    const scale     = settings.uiScale || 1.0;
    // Reserve room for the existing 5% hover zoom as well as panel padding.
    // Theme limits its options, keeping Back outside the scrollable area.
    const viewMaxHeight = Math.max(80, (window.innerHeight - 24) / (scale * 1.05) - PANEL_PADDING_PX * 2 - 2) + 'px';
    displayDiv.style.setProperty('--gemini-view-max-height', viewMaxHeight);
    displayDiv.style.maxHeight = currentView === 'settings'
        ? viewMaxHeight
        : '';
    displayDiv.style.overflowY = currentView === 'settings' ? 'auto' : '';
    displayDiv.style.scrollbarWidth = currentView === 'settings' ? 'thin' : '';
    const w         = displayDiv.offsetWidth;
    const h         = displayDiv.offsetHeight;
    const overflowX = (w * scale - w) / 2;
    const overflowY = (h * scale - h) / 2;
    const maxLeft   = Math.max(overflowX, window.innerWidth  - w - overflowX);
    const maxTop    = Math.max(overflowY, window.innerHeight - h - overflowY);
    const left      = Math.round(Math.min(Math.max(overflowX, displayDiv.offsetLeft), maxLeft));
    const top       = Math.round(Math.min(Math.max(overflowY, displayDiv.offsetTop),  maxTop));
    if (left !== displayDiv.offsetLeft) { displayDiv.style.left = left + 'px'; displayDiv.style.right = 'auto'; }
    if (top  !== displayDiv.offsetTop)  { displayDiv.style.top  = top  + 'px'; }
}

function updateDisplay(data, fromDataRefresh = false) {
    createDisplay();
    const styles = getOriginalStyles();
    Object.assign(displayDiv.style, styles);
    displayDiv.dataset.theme = settings.theme;
    // A width change resizes from the left edge, which drags a right-docked panel
    // sideways across the page. Remember where its right edge was, and put it back
    // once the new view has rendered — the width follows the content, not minWidth
    // alone, so this has to be measured after the innerHTML swap below.
    const boxBefore   = displayDiv.getBoundingClientRect();
    const rightDocked = (boxBefore.left + boxBefore.right) / 2 > window.innerWidth / 2;
    displayDiv.style.minWidth = currentPanelWidth() + "px";

    // Background refreshes must not rebuild the navigation pages while in use.
    if (fromDataRefresh && currentView !== 'main') {
        lastData = { ...data };
        return;
    }

    if (currentView === 'settings')    showSettingsView();
    else if (currentView === 'themes') showThemeView();
    else if (currentView === 'about')  showAboutView();
    else if (settings.miniMode)        showMiniView(data);
    else                               showMainView(data);

    if (rightDocked) {
        const shift = boxBefore.right - displayDiv.getBoundingClientRect().right;
        if (Math.abs(shift) >= 1) {
            displayDiv.style.left  = Math.round(displayDiv.offsetLeft + shift) + 'px';
            displayDiv.style.right = 'auto';
            savePosition(displayDiv.offsetTop, displayDiv.offsetLeft);
        }
    }

    applyCurrentUIScale();
    keepOnScreen();
    lastData = { ...data };
    addAnimationStyles();
}

// ── 10. View Renderers ───────────────────────────────────────
function showMainView(data) {
    const colors = getTextColors();
    const hasData = data.pct5h !== null;

    if (isCollapsed) {
        // 80px — text labels don't fit; reuse Mini Mode's indicators.
        let titleText  = '…';
        let titleColor = colors.loading;
        if (data.isSignedOut)   { titleText = '🔒'; }
        else if (data.isError)  { titleText = '⚠'; }
        else if (hasData)       { titleText = `${data.pct5h}%`; titleColor = getQuotaColor(data.pct5h).color; }
        displayDiv.innerHTML = `
            <div style="padding: 2px 0;">
                <strong style="color: ${titleColor}; font-size: 14px; display: block; text-align: center; margin: 0;">${titleText}</strong>
            </div>
        `;
        displayDiv.appendChild(createCollapseButton(true));
        displayDiv.appendChild(createSettingsButton(true));
        return;
    }

    if (!hasData) {
        let bodyHtml;
        if (data.isSignedOut) {
            bodyHtml = `<div style="text-align: center; padding: 4px 0; max-width: ${PANEL_INNER_WIDTH_PX}px; margin: 0 auto;">
                   <div style="font-size: 20px; margin-bottom: 6px;">🔒</div>
                   <div style="font-size: 12px; font-weight: bold; color: ${colors.value}; margin-bottom: 8px;">Looks like you're not signed in</div>
                   <div style="font-size: 11px; color: ${colors.label}; line-height: 1.5; margin-bottom: 10px;">
                       Please sign in to your Google account.
                   </div>
                   <div style="font-size: 11px; color: ${colors.label}; line-height: 1.5;">
                       Already signed in? A fix for Gemini's latest update is on the way.
                   </div>
               </div>`;
        } else if (data.isError) {
            bodyHtml = `<div style="text-align: center; padding: 4px 0; max-width: ${PANEL_INNER_WIDTH_PX}px; margin: 0 auto;">
                   <div style="font-size: 20px; margin-bottom: 6px; color: ${getQuotaColor(WARNING_THRESHOLD).color};">⚠</div>
                   <div style="font-size: 12px; font-weight: bold; color: ${colors.value}; margin-bottom: 8px;">Usage data unavailable</div>
                   <div style="font-size: 11px; color: ${colors.label}; line-height: 1.5; margin-bottom: 14px;">
                       Likely a Gemini update, or a temporary network issue.
                   </div>
                   <div style="font-size: 11px; color: ${colors.label}; line-height: 1.5; margin-bottom: 12px; font-style: italic;">
                       Thanks for your patience over a few days while we figure out what Google changed this time.
                   </div>
                   <a href="https://gemini.google.com/usage" target="_blank" rel="noopener noreferrer" class="no-drag"
                      style="font-size: 11px; color: ${colors.current}; text-decoration: none;">View usage page →</a>
                   <div class="gemini-pulse" style="font-size: 10px; color: ${colors.loading}; margin-top: 8px;">Retrying automatically...</div>
               </div>`;
        } else {
            bodyHtml = `<div style="color: ${colors.loading}; text-align: center; font-size: 13px;">Waiting for data...</div>`;
        }

        displayDiv.innerHTML = `
            <strong style="color: ${colors.title}; font-size: 16px; display: block; text-align: center;">Gemini Usage</strong>
            <div style="margin-top: 8px;">${bodyHtml}</div>
        `;
        displayDiv.appendChild(createCollapseButton());
        displayDiv.appendChild(createSettingsButton());
        displayDiv.appendChild(createResizeHandle());
        return;
    }

    const color5h     = getQuotaColor(data.pct5h);
    const color7d     = getQuotaColor(data.pct7d);
    const countdown5h = formatCountdown(data.resetTime5h);
    const countdown7d = formatCountdown(data.resetTime7d);
    // Formatted at render time so a time-format toggle applies immediately.
    const resetStr5h  = formatResetTime5h(data.resetTime5h);
    const resetStr7d  = formatResetTime7d(data.resetTime7d);

    const weeklySection = settings.hideWeekly ? '' : `
        <div style="margin-bottom: 4px;">
            <div style="font-size: 12px; color: ${colors.section}; font-weight: bold; margin-bottom: 4px;">Weekly limit</div>
            <div style="font-size: 13px; font-weight: bold; color: ${color7d.color};">${data.pct7d}% used</div>
            ${createProgressBar(data.pct7d, color7d)}
            ${resetStr7d  ? `<div style="font-size: 11px; color: ${colors.label}; margin-top: 4px;">${resetStr7d}</div>`  : ''}
            ${countdown7d      ? `<div style="font-size: 11px; color: ${colors.label};">${countdown7d}</div>`                        : ''}
        </div>
    `;

    const usageSection = `
        <div style="margin-bottom: ${settings.hideWeekly ? '4px' : '14px'};">
            <div style="font-size: 12px; color: ${colors.section}; font-weight: bold; margin-bottom: 4px;">Current usage</div>
            <div style="font-size: 13px; font-weight: bold; color: ${color5h.color};">${data.pct5h}% used</div>
            ${createProgressBar(data.pct5h, color5h)}
            ${resetStr5h  ? `<div style="font-size: 11px; color: ${colors.label}; margin-top: 4px;">${resetStr5h}</div>`  : ''}
            ${countdown5h      ? `<div style="font-size: 11px; color: ${colors.label};">${countdown5h}</div>`                        : ''}
        </div>
        ${weeklySection}
    `;

    displayDiv.innerHTML = `
        <strong style="color: ${colors.title}; font-size: 16px; display: block; text-align: center;">Gemini Usage</strong>
        <div style="margin-top: 8px;">
            ${usageSection}
        </div>
    `;

    displayDiv.appendChild(createCollapseButton());
    displayDiv.appendChild(createSettingsButton());
    displayDiv.appendChild(createResizeHandle());
}

function showMiniView(data) {
    const colors  = getTextColors();
    const hasData = data.pct5h !== null;

    if (!hasData) {
        let indicator     = '…';
        let indicatorSize = '10px';
        if (data.isSignedOut)   { indicator = '🔒'; indicatorSize = '14px'; }
        else if (data.isError)  { indicator = '⚠';  indicatorSize = '14px'; }
        displayDiv.innerHTML = `
            <div style="padding: 4px 6px; text-align: center; position: relative;">
                <div style="font-size: 10px; color: ${colors.label}; margin-bottom: 4px;">Usage</div>
                <div style="font-size: ${indicatorSize}; color: ${colors.loading};">${indicator}</div>
            </div>
        `;
        displayDiv.appendChild(createSettingsButton(true));
        return;
    }

    const color5h = getQuotaColor(data.pct5h);
    const color7d = getQuotaColor(data.pct7d);

    const weeklyBlock = settings.hideWeekly ? '' : `
            <div>
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-size: 9px; color: ${colors.label};">7d</span>
                    <span style="font-size: 11px; font-weight: bold; color: ${color7d.color};">${data.pct7d}%</span>
                </div>
                ${createProgressBar(data.pct7d, color7d)}
            </div>`;

    const contentHtml = `
        <div style="display: flex; flex-direction: column; gap: 6px;">
            <div>
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-size: 9px; color: ${colors.label};">5h</span>
                    <span style="font-size: 11px; font-weight: bold; color: ${color5h.color};">${data.pct5h}%</span>
                </div>
                ${createProgressBar(data.pct5h, color5h)}
            </div>
            ${weeklyBlock}
        </div>
    `;

    displayDiv.innerHTML = `
        <div style="padding: 4px 6px; text-align: center; position: relative;">
            <div style="font-size: 10px; color: ${colors.label}; margin-bottom: 6px;">Usage</div>
            ${contentHtml}
        </div>
    `;
    displayDiv.appendChild(createSettingsButton(true));
}

function showSettingsView() {
    const colors = getTextColors();
    displayDiv.innerHTML = `
        <strong style="color: ${colors.title}; font-size: 16px; display: block; text-align: center;">Settings</strong>
        <div style="margin-top: 8px;">
            <div style="padding: 6px; margin-bottom: 6px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div style="font-size: 13px; font-weight: bold; color: ${colors.title};">Mini Mode</div>
                    <div id="mini-mode-toggle" style="margin-left: 8px;"></div>
                </div>
            </div>
            <div style="padding: 6px; margin-bottom: 6px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div style="font-size: 13px; font-weight: bold; color: ${colors.title};">Hide Weekly</div>
                    <div id="hide-weekly-toggle" style="margin-left: 8px;"></div>
                </div>
            </div>
            <div style="padding: 6px; margin-bottom: 6px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div style="font-size: 13px; font-weight: bold; color: ${colors.title};">24-hour Time</div>
                    <div id="time-format-toggle" style="margin-left: 8px;"></div>
                </div>
            </div>

            <div style="padding: 6px; margin-bottom: 6px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div style="font-size: 13px; font-weight: bold; color: ${colors.title};">Theme</div>
                    <button id="show-themes" type="button" class="no-drag" aria-label="Choose theme" style="
                        background: ${getTheme().control}; border: 1px solid ${colors.label}; color: ${colors.title};
                        padding: 3px 8px; border-radius: 4px; cursor: pointer; font-size: 11px;
                        transition: all 0.2s ease;
                    ">${getTheme().name} ›</button>
                </div>
            </div>
            <div style="padding: 6px; margin-bottom: 6px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div style="font-size: 13px; font-weight: bold; color: ${colors.title};">Reset UI</div>
                    <button id="reset-position-btn" class="no-drag" style="
                        background: ${getTheme().control};
                        border: 1px solid ${colors.label}; color: ${colors.title};
                        padding: 4px; border-radius: 4px; cursor: pointer; font-size: 12px;
                        transition: all 0.2s ease; width: 24px; height: 24px;
                        display: flex; align-items: center; justify-content: center;
                    " title="Restore default position and size">↺</button>
                </div>
            </div>
            <div class="no-drag" style="text-align: center; margin-top: 8px; display: flex; justify-content: space-between;">
                <button id="close-settings" style="
                    background: ${getTheme().control};
                    border: 1px solid ${colors.label}; color: ${colors.title};
                    padding: 3px 10px; border-radius: 4px; cursor: pointer; font-size: 10px;
                    flex: 1; margin-right: 4px; transition: all 0.2s ease;
                ">Back</button>
                <button id="show-about" style="
                    background: ${getTheme().control};
                    border: 1px solid ${colors.label}; color: ${colors.title};
                    padding: 3px 10px; border-radius: 4px; cursor: pointer; font-size: 10px;
                    flex: 1; margin-left: 4px; transition: all 0.2s ease;
                ">About</button>
            </div>
        </div>
    `;

    // Wire up buttons
    const closeBtn = displayDiv.querySelector('#close-settings');
    closeBtn.onclick = showMain;
    addButtonHover(closeBtn);

    const aboutBtn = displayDiv.querySelector('#show-about');
    aboutBtn.onclick = showAbout;
    addButtonHover(aboutBtn);

    // Toggles
    displayDiv.querySelector('#mini-mode-toggle').appendChild(
        createToggle(settings.miniMode, (v) => { settings.miniMode = v; saveSettings(); })
    );

    displayDiv.querySelector('#hide-weekly-toggle').appendChild(
        createToggle(settings.hideWeekly, (v) => { settings.hideWeekly = v; saveSettings(); })
    );

    displayDiv.querySelector('#time-format-toggle').appendChild(
        createToggle(settings.use24Hour, (v) => { settings.use24Hour = v; saveSettings(); })
    );

    const themeBtn = displayDiv.querySelector('#show-themes');
    themeBtn.onclick = showThemes;
    addButtonHover(themeBtn);

    // Reset position
    const resetBtn = displayDiv.querySelector('#reset-position-btn');
    resetBtn.onclick = () => {
        const { top, left } = getDefaultPosition();
        displayDiv.style.top   = top + 'px';
        displayDiv.style.left  = left + 'px';
        displayDiv.style.right = 'auto';
        savePosition(top, left);
        settings.uiScale = 1.0;
        saveSettings();
        showMain();
    };
    addButtonHover(resetBtn);

    displayDiv.appendChild(createResizeHandle());
}

function showThemeView() {
    const colors = getTextColors();
    displayDiv.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 12px; max-height: var(--gemini-view-max-height);">
            <strong id="gemini-theme-label" style="color: ${colors.title}; font-size: 16px; text-align: center; flex-shrink: 0;">Theme</strong>
            <div id="theme-options" class="no-drag" style="min-height: 0; overflow-y: auto; padding: 6px; scrollbar-width: thin;">
                <div id="theme-picker"></div>
                <div style="margin-top: 14px;">
                    <div id="gemini-background-label" style="font-size: 13px; font-weight: bold; color: ${colors.title}; margin-bottom: 8px;">Background</div>
                    <div id="background-picker"></div>
                </div>
            </div>
            <div class="no-drag" style="text-align: center; flex-shrink: 0; width: 100%; max-width: ${PANEL_INNER_WIDTH_PX}px; margin: 0 auto;">
                <button id="close-theme" type="button" style="
                    background: ${getTheme().control};
                    border: 1px solid ${colors.label}; color: ${colors.title};
                    padding: 3px 10px; border-radius: 4px; cursor: pointer; font-size: 10px;
                    width: 100%; transition: all 0.2s ease;
                ">Back</button>
            </div>
        </div>
    `;
    displayDiv.querySelector('#theme-picker').appendChild(createThemePicker());
    displayDiv.querySelector('#background-picker').appendChild(createBackgroundPicker());
    const backBtn = displayDiv.querySelector('#close-theme');
    backBtn.onclick = () => {
        showSettings();
        displayDiv.querySelector('#show-themes').focus({ preventScroll: true });
    };
    addButtonHover(backBtn);
    displayDiv.appendChild(createResizeHandle());
}

function showAboutView() {
    const colors = getTextColors();
    displayDiv.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 12px; max-width: ${PANEL_INNER_WIDTH_PX}px; margin: 0 auto;">
            <strong style="color: ${colors.title}; font-size: 16px; display: block; text-align: center; flex-shrink: 0;">About</strong>
            <div>
                <div style="color: ${colors.title}; font-size: 14px; font-weight: bold; margin-bottom: 8px;">Gemini Usage Monitor</div>
                <div style="color: ${colors.label}; font-size: 12px; margin-bottom: 4px;"><strong>Version:</strong> ${chrome.runtime.getManifest().version}</div>
                <div style="color: ${colors.label}; font-size: 12px; margin-bottom: 12px;"><strong>Author:</strong> Joshua Wang</div>

                <div style="color: ${colors.value}; font-size: 12px; line-height: 1.5; margin-bottom: 12px;">
                    Built to make Gemini smoother to use. Simple and free.
                </div>

                <div style="color: ${colors.value}; font-size: 12px; line-height: 1.5;">
                    If it helps you,<br>
                    please <a href="https://chromewebstore.google.com/detail/cdepnbhodggenlkdeelnocfckdendhad" target="_blank" rel="noopener noreferrer" class="no-drag" style="color: ${colors.current}; text-decoration: underline;">leave a review</a><br>
                    and share it with friends.
                </div>

                <div style="color: ${colors.value}; font-size: 12px; line-height: 1.5; margin-top: 12px;">
                    Thank you for using it! 😊
                </div>
            </div>
            <div class="no-drag" style="text-align: center; flex-shrink: 0;">
                <button id="close-about" style="
                    background: ${getTheme().control};
                    border: 1px solid ${colors.label}; color: ${colors.title};
                    padding: 3px 10px; border-radius: 4px; cursor: pointer; font-size: 10px;
                    width: 100%; transition: all 0.2s ease;
                ">Back</button>
            </div>
        </div>
    `;
    const closeBtn = displayDiv.querySelector('#close-about');
    closeBtn.onclick = showMain;
    addButtonHover(closeBtn);

    displayDiv.appendChild(createResizeHandle());
}

// ── 11. Navigation Helpers ───────────────────────────────────
function showSettings() { currentView = 'settings'; updateDisplay(lastData); }
function showThemes()  { currentView = 'themes'; updateDisplay(lastData); }
function showAbout()    { currentView = 'about';    updateDisplay(lastData); }
function showMain()     { currentView = 'main';     updateDisplay(lastData); }

function addButtonHover(btn) {
    btn.onmouseenter = () => {
        btn.style.background  = getTheme().hover;
        btn.style.borderColor = getTheme().accent;
    };
    btn.onmouseleave = () => {
        btn.style.background  = getTheme().control;
        btn.style.borderColor = getTextColors().label;
    };
}

// ── 12. Animation Styles ─────────────────────────────────────
function addAnimationStyles() {
    if (!document.head.querySelector("#gemini-monitor-styles")) {
        const styleSheet = document.createElement("style");
        styleSheet.id = "gemini-monitor-styles";
        styleSheet.textContent = `
            @keyframes geminiPulse {
                0%, 100% { opacity: 0.5; }
                50%      { opacity: 1; }
            }
            #gemini-usage-monitor {
                user-select: none;
                -webkit-user-select: none;
                -moz-user-select: none;
                -ms-user-select: none;
            }
            #gemini-usage-monitor .no-drag {
                pointer-events: auto;
            }
            #gemini-usage-monitor .gemini-pulse {
                animation: geminiPulse 2s ease-in-out infinite;
            }
            #gemini-usage-monitor .gemini-theme-card:focus-visible,
            #gemini-usage-monitor .gemini-background-card:focus-visible {
                outline: 2px solid currentColor;
                outline-offset: 3px;
            }
            #gemini-usage-monitor[data-theme="pixel"] button {
                font-family: inherit;
            }
        `;
        document.head.appendChild(styleSheet);
    }
}

// ── 13. Data Fetching ────────────────────────────────────────
const POLL_INTERVAL_MS           = 30 * 1000;
const CACHE_WINDOW_MS            = 25 * 1000;   // Skip fetch if another tab fetched within this window
const TOKEN_REFRESH_COOLDOWN_MS  = 60 * 1000;   // Min interval between on-demand token refresh requests
const SIGNED_OUT_TIMEOUT_MS      = 35 * 1000;   // Interceptor's last token retry fires at 30s
const STARTUP_DATA_MAX_AGE_MS    = 120 * 1000;  // On startup, show cached data + skip signed-out if no older than this (~2 min)
const FAIL_THRESHOLD             = 3;

// Multi-account: /u/N pages must fetch with the same /u/N prefix (else Google
// routes to the default account) and cache under per-account keys.
const ACCOUNT_ID     = (location.pathname.match(/^\/u\/(\d+)(\/|$)/) || [])[1] || '0';
const ACCOUNT_PREFIX = ACCOUNT_ID === '0' ? '' : `/u/${ACCOUNT_ID}`;
const ACCOUNT_SUFFIX = ACCOUNT_ID === '0' ? '' : `_u${ACCOUNT_ID}`;
const API_URL        = `https://gemini.google.com${ACCOUNT_PREFIX}/_/BardChatUi/data/batchexecute?rpcids=jSf9Qc&source-path=/usage`;
const DATA_KEY       = 'geminiUsageData' + ACCOUNT_SUFFIX;
const FETCH_TIME_KEY = 'geminiUsageFetchTime' + ACCOUNT_SUFFIX;

let atToken                 = '';
let failCount               = 0;
let lastTokenRefreshRequest = 0;
let signedOutTimeout        = null;

function setStatusDisplay(extra) {
    updateDisplay({
        pct5h: null, pct7d: null, resetTime5h: null, resetTime7d: null,
        ...extra
    }, true);
}

// batchexecute may append extra chunks after the data block, which makes a
// parse of "everything after the first [" fail and the panel falsely show an
// error. Extract just the first complete top-level array by bracket matching —
// unlike splitting on newlines this holds regardless of chunking or formatting.
function firstJsonArray(text, start) {
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < text.length; i++) {
        const c = text[i];
        if (esc) { esc = false; continue; }
        if (inStr && c === '\\') { esc = true; continue; }
        if (c === '"') { inStr = !inStr; continue; }
        if (inStr) continue;
        if (c === '[') depth++;
        else if (c === ']' && --depth === 0) return text.substring(start, i + 1);
    }
    return null;
}

let warnedNewType = false;  // canary: log once if an unhandled limit type appears
function parseLimits(text) {
    if (!text.includes('jSf9Qc')) return null;
    const start = text.indexOf('[');
    if (start === -1) return null;
    try {
        const block = firstJsonArray(text, start);
        if (!block) return null;
        const outer = JSON.parse(block);
        const inner = JSON.parse(outer[0][2]);
        const limits = inner[1];
        if (!Array.isArray(limits)) return null;
        const result = {};
        for (const limit of limits) {
            if (limit[2] === 1) {
                result.remaining5h = limit[0];
                result.ratio5h     = limit[1];
                result.resetTime5h = limit[3]?.[0]?.[0];
            } else if (limit[2] === 2) {
                result.remaining7d = limit[0];
                result.ratio7d     = limit[1];
                result.resetTime7d = limit[3]?.[0]?.[0];
            } else if (limit[2] !== 4 && !warnedNewType) {
                // type 4 is a known Pro-only extra we intentionally ignore;
                // anything else means Google added a new quota type.
                warnedNewType = true;
                console.warn('[GeminiUsage] unrecognized limit type', limit[2], '— quota structure may have changed');
            }
        }
        // Both limits required — partial results count as failure so the Error
        // UI surfaces instead of a silent "Waiting...". A ratio must also be a
        // real 0–1 number: a shape drift passing `!= null` would otherwise
        // render NaN% with a full green bar and bypass the Error path entirely.
        const validRatio = (r) => typeof r === 'number' && r >= 0 && r <= 1;
        return (validRatio(result.ratio5h) && validRatio(result.ratio7d)) ? result : null;
    } catch (e) {
        console.error('[GeminiUsage] parse error:', e);
        return null;
    }
}

async function fetchAndPost() {
    if (!atToken) return;

    // If another tab fetched within the cache window, reuse its data instead.
    try {
        const stored = await chrome.storage.local.get([DATA_KEY, FETCH_TIME_KEY]);
        if (stored[FETCH_TIME_KEY] &&
            Date.now() - stored[FETCH_TIME_KEY] < CACHE_WINDOW_MS &&
            stored[DATA_KEY]) {
            updateDisplay(buildDisplayData(stored[DATA_KEY]), true);
            return;
        }
    } catch (e) {}

    try {
        const res = await fetch(
            API_URL,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
                body: new URLSearchParams({
                    'f.req': '[[["jSf9Qc","[]",null,"generic"]]]',
                    'at': atToken
                }).toString()
            }
        );
        const text = await res.text();
        const limits = parseLimits(text);
        if (limits) {
            failCount = 0;
            updateDisplay(buildDisplayData(limits), true);
            chrome.storage.local.set({
                [DATA_KEY]: limits,
                [FETCH_TIME_KEY]: Date.now()
            });
        } else {
            onFailure();
        }
    } catch (e) {
        onFailure();
    }
}

function onFailure() {
    failCount++;
    // Might be a rotated CSRF token — ask interceptor for a fresh one (rate-limited).
    if (Date.now() - lastTokenRefreshRequest > TOKEN_REFRESH_COOLDOWN_MS) {
        lastTokenRefreshRequest = Date.now();
        window.postMessage({ type: 'GEMINI_REFRESH_REQUEST' }, '*');
    }
    if (failCount >= FAIL_THRESHOLD) {
        setStatusDisplay({ isError: true });
    }
}

// ── 14. Initialization ───────────────────────────────────────
loadSettings();
updateDisplay(buildDisplayData(null));

// No token after interceptor's full retry window → almost certainly signed out.
signedOutTimeout = setTimeout(() => {
    signedOutTimeout = null;
    if (!atToken) setStatusDisplay({ isSignedOut: true });
}, SIGNED_OUT_TIMEOUT_MS);

// Show cached data at startup and cancel the signed-out check (onChanged only
// fires on NEW writes, so a late-opened tab would falsely flip to signed-out).
chrome.storage.local.get([DATA_KEY, FETCH_TIME_KEY]).then((stored) => {
    if (atToken) return;  // our own token already arrived; the normal flow owns the UI
    if (stored[DATA_KEY] &&
        stored[FETCH_TIME_KEY] &&
        Date.now() - stored[FETCH_TIME_KEY] < STARTUP_DATA_MAX_AGE_MS) {
        if (signedOutTimeout) {
            clearTimeout(signedOutTimeout);
            signedOutTimeout = null;
        }
        updateDisplay(buildDisplayData(stored[DATA_KEY]), true);
    }
}).catch(() => {});

window.addEventListener('message', (event) => {
    if (event.source !== window || event.data?.type !== 'GEMINI_AT_TOKEN') return;
    if (signedOutTimeout) {
        clearTimeout(signedOutTimeout);
        signedOutTimeout = null;
    }
    const isFirstToken = !atToken;
    atToken = event.data.token;
    if (isFirstToken) {
        fetchAndPost();
        setInterval(fetchAndPost, POLL_INTERVAL_MS);
    }
});

// Our listener (document_idle) may have missed interceptor's early broadcasts
// (document_start) — request a fresh token to cover the race.
window.postMessage({ type: 'GEMINI_REFRESH_REQUEST' }, '*');

// Browser zoom fires resize too.
let resizeDebounce = null;
window.addEventListener('resize', () => {
    clearTimeout(resizeDebounce);
    resizeDebounce = setTimeout(keepOnScreen, 150);
});

// When another tab fetches new data, update this tab's UI immediately
chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[DATA_KEY]) return;
    const newData = changes[DATA_KEY].newValue;
    if (newData) {
        // Cross-tab data proves signed-in — cancel the pending signed-out timeout.
        if (signedOutTimeout) {
            clearTimeout(signedOutTimeout);
            signedOutTimeout = null;
        }
        failCount = 0;
        updateDisplay(buildDisplayData(newData), true);
    }
});
