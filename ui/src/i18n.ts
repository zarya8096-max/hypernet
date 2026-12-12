import type { InterfaceKind, TimeRange } from './types';

export type Lang = 'fa' | 'en';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toLocalizedDigits(input: string | number, usePersian: boolean): string {
  const str = String(input);
  if (!usePersian) return str;
  return str
    .replace(/\./g, '٫')
    .replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

export function formatBytes(bytes: number, lang: Lang, persianDigits: boolean): string {
  if (bytes <= 0) {
    return lang === 'fa'
      ? `${toLocalizedDigits('0', persianDigits)} بیت`
      : '0 B';
  }
  const unitsFa = ['بیت', 'کیلوبایت', 'مگابایت', 'گیگابایت', 'ترابایت'];
  const unitsEn = ['B', 'KB', 'MB', 'GB', 'TB'];
  const k = 1024;
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), 4);
  const val = bytes / Math.pow(k, idx);
  const formatted = idx === 0 ? Math.round(val).toString() : val.toFixed(1);
  const localizedNum = toLocalizedDigits(formatted, lang === 'fa' && persianDigits);
  const unit = lang === 'fa' ? unitsFa[idx] : unitsEn[idx];
  return `${localizedNum} ${unit}`;
}

export function formatSpeed(bps: number, lang: Lang, persianDigits: boolean): string {
  return `${formatBytes(bps, lang, persianDigits)}/${lang === 'fa' ? 'ث' : 's'}`;
}

export const translations = {
  fa: {
    appName: 'HyperNet',
    appSubtitle: 'رصد مصرف اینترنت و فایروال برنامه‌ها',
    navApps: 'برنامه‌ها',
    navOverview: 'نمای کلی',
    navRules: 'قوانین و سقف مصرف',
    navSettings: 'تنظیمات',
    detailsTitle: 'جزئیات',
    versionPrefix: 'نسخه:',
    searchApps: 'جستجوی برنامه...',
    sortByUsage: 'بیشترین مصرف',
    sortBySpeed: 'سرعت لحظه‌ای',
    sortByName: 'نام برنامه',
    activeNow: 'در حال استفاده',
    idle: 'غیرفعال',
    blocked: 'محدودشده',
    foreground: 'پیش‌زمینه',
    background: 'پس‌زمینه',
    download: 'دریافت',
    upload: 'ارسال',
    total: 'مجموع',
    networkControlTitle: 'مدیریت اتصال شبکه',
    cellularLabel: 'اینترنت همراه',
    cellularDesc: 'دسترسی از طریق مودم همراه / هات‌اسپات',
    ethernetLabel: 'کابل شبکه (Ethernet)',
    ethernetDesc: 'دسترسی از طریق اتصال سیمی LAN',
    wifiLabel: 'Wi-Fi',
    wifiDesc: 'دسترسی از طریق شبکه بی‌سیم',
    backgroundDataLabel: 'داده‌های پس‌زمینه',
    hourlyChartMode: 'نمودار ساعتی',
    liveSpeedMode: 'سرعت لحظه‌ای',
    activeConnections: 'اتصالات فعال',
    noConnections: 'هیچ اتصال شبکه فعالی برای این برنامه ثبت نشده است.',
    noDataSelected: 'برنامه‌ای را برای مشاهده جزئیات انتخاب کنید',
    enableDemoPrompt: 'داده‌ای ثبت نشده یا محیط محدود است. برای پیش‌نمایش داده‌های نمونه را فعال کنید.',
    enableDemoBtn: 'بارگذاری داده‌های نمونه',
    ranges: {
      today: 'امروز',
      yesterday: 'دیروز',
      last7Days: '۷ روز گذشته',
      thisMonth: 'این ماه',
      lastMonth: 'ماه گذشته',
    } as Record<TimeRange, string>,
    interfaces: {
      all: 'همه شبکه‌ها',
      wifi: 'Wi-Fi',
      ethernet: 'Ethernet',
      cellular: 'اینترنت همراه',
      other: 'سایر',
    } as Record<InterfaceKind, string>,
    overviewTodayTotal: 'مصرف کل بازه',
    overviewLiveSpeed: 'سرعت لحظه‌ای سیستم',
    overviewActiveApps: 'برنامه‌های فعال',
    overviewRestrictedApps: 'برنامه‌های محدودشده',
    overviewTopApps: 'پرمصرف‌ترین برنامه‌ها',
    overviewInterfaceShare: 'سهم هر رابط شبکه',
    quotaTitle: 'سقف مصرف ماهانه',
    quotaDaily: 'سقف روزانه (گیگابایت)',
    quotaMonthly: 'سقف ماهانه (گیگابایت)',
    quotaAlertPct: 'آستانه هشدار (%)',
    quotaBlockBgCell: 'مسدودسازی خودکار پس‌زمینه روی اینترنت همراه',
    saveQuota: 'ذخیره تنظیمات سقف مصرف',
    savedSuccess: 'تغییرات ذخیره شد',
    systemHealthTitle: 'وضعیت موتور سیستم‌عامل و فایروال',
    privilegeOk: 'دسترسی فایروال فعال',
    privilegeWarn: 'حالت فقط‌خواندنی (نیاز به دسترسی مدیر/Root)',
    settingsLanguage: 'زبان رابط کاربری',
    settingsTheme: 'پوسته ظاهری',
    themeLight: 'روشن شیائومی',
    themeDark: 'شب تیره',
    themePaper: 'کاغذی گرم',
    themeNordic: 'مینیمال نوردیک',
    blockAll: 'مسدودسازی همه',
    allowAll: 'آزادسازی همه',
    copyPath: 'کپی مسیر',
    copied: 'کپی شد',
    showConnections: 'مشاهده اتصالات فعال',
    hideConnections: 'بستن اتصالات',
    elevationHintLinux: 'دستور فعال‌سازی فایروال در لینوکس:',
    elevationHintWin: 'برای اعمال قوانین فایروال ویندوز، برنامه را با Run as Administrator اجرا کنید.',
    settingsPersianDigits: 'نمایش ارقام فارسی',
    settingsPollInterval: 'بازه بروزرسانی (میلی‌ثانیه)',
    settingsDemoMode: 'حالت شبیه‌ساز آزمایشی (Demo)',
    settingsResetUsage: 'پاک‌سازی تاریخچه مصرف',
    protocol: 'پروتکل',
    localAddr: 'آدرس محلی',
    remoteAddr: 'مقصد',
    state: 'وضعیت',
    interfaceCol: 'رابط',
    allAppsCount: 'برنامه',
  },
  en: {
    appName: 'HyperNet',
    appSubtitle: 'Per-App Data Monitor & Firewall',
    navApps: 'Apps',
    navOverview: 'Overview',
    navRules: 'Rules & Quotas',
    navSettings: 'Settings',
    detailsTitle: 'Details',
    versionPrefix: 'Version:',
    searchApps: 'Search apps...',
    sortByUsage: 'Highest Usage',
    sortBySpeed: 'Live Speed',
    sortByName: 'App Name',
    activeNow: 'Active',
    idle: 'Idle',
    blocked: 'Restricted',
    foreground: 'Foreground',
    background: 'Background',
    download: 'Download',
    upload: 'Upload',
    total: 'Total',
    networkControlTitle: 'Network connection management',
    cellularLabel: 'Cellular / Hotspot',
    cellularDesc: 'Allow access over metered / mobile adapters',
    ethernetLabel: 'Ethernet (Wired)',
    ethernetDesc: 'Allow access over wired LAN interfaces',
    wifiLabel: 'Wi-Fi',
    wifiDesc: 'Allow access over wireless interfaces',
    backgroundDataLabel: 'Background data',
    hourlyChartMode: 'Hourly (0:00–24:00)',
    liveSpeedMode: 'Live Throughput',
    activeConnections: 'Active Connections',
    noConnections: 'No active sockets detected for this application.',
    noDataSelected: 'Select an application to inspect traffic details',
    enableDemoPrompt: 'No traffic recorded yet. Load realistic sample data to preview the UI.',
    enableDemoBtn: 'Load Sample Data',
    ranges: {
      today: 'Today',
      yesterday: 'Yesterday',
      last7Days: 'Last 7 Days',
      thisMonth: 'This Month',
      lastMonth: 'Last Month',
    } as Record<TimeRange, string>,
    interfaces: {
      all: 'All Networks',
      wifi: 'Wi-Fi',
      ethernet: 'Ethernet',
      cellular: 'Cellular',
      other: 'Other',
    } as Record<InterfaceKind, string>,
    overviewTodayTotal: 'Total Period Usage',
    overviewLiveSpeed: 'Live System Throughput',
    overviewActiveApps: 'Active Apps',
    overviewRestrictedApps: 'Restricted Apps',
    overviewTopApps: 'Top Bandwidth Consumers',
    overviewInterfaceShare: 'Usage by Network Interface',
    quotaTitle: 'Monthly Data Plan & Quota',
    quotaDaily: 'Daily Limit (GB)',
    quotaMonthly: 'Monthly Limit (GB)',
    quotaAlertPct: 'Alert Threshold (%)',
    quotaBlockBgCell: 'Auto-block background data on Cellular / Hotspot',
    saveQuota: 'Save Quota Policy',
    savedSuccess: 'Settings saved',
    systemHealthTitle: 'OS Collector & Firewall Engine',
    privilegeOk: 'Firewall Enforcement Active',
    privilegeWarn: 'Read-Only Mode (Requires Admin / Root)',
    settingsLanguage: 'Interface Language',
    settingsTheme: 'Theme',
    themeLight: 'HyperOS Pure',
    themeDark: 'Midnight Slate',
    themePaper: 'Warm Paper',
    themeNordic: 'Nordic Sage',
    blockAll: 'Block All',
    allowAll: 'Allow All',
    copyPath: 'Copy Path',
    copied: 'Copied',
    showConnections: 'Inspect Active Sockets',
    hideConnections: 'Hide Sockets',
    elevationHintLinux: 'Grant Linux firewall capability:',
    elevationHintWin: 'Run HyperNet as Administrator to enforce Windows Defender Firewall rules.',
    settingsPersianDigits: 'Use Persian Numerals',
    settingsPollInterval: 'Polling Interval (ms)',
    settingsDemoMode: 'Interactive Demo Simulator',
    settingsResetUsage: 'Clear Usage History',
    protocol: 'Proto',
    localAddr: 'Local',
    remoteAddr: 'Remote',
    state: 'State',
    interfaceCol: 'Interface',
    allAppsCount: 'apps',
  },
} as const;
