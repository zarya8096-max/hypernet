use std::sync::Arc;
use std::time::Duration;

use hypernet_core::{
    AppDetail, AppRule, AppSettings, AppUsageSummary, DashboardOverview, HyperNetEngine,
    InterfaceKind, QuotaConfig, RuleUpdateRequest, SystemCapabilities, TimeRange,
};
use serde::Serialize;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, Manager, State};

struct DesktopState {
    engine: Arc<HyperNetEngine>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RuleUpdateResult {
    rule: AppRule,
    enforced: bool,
    message: String,
}

#[tauri::command]
fn get_apps(
    state: State<DesktopState>,
    range: TimeRange,
    interface: InterfaceKind,
) -> Result<Vec<AppUsageSummary>, String> {
    state
        .engine
        .get_apps(range, interface)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_app_detail(
    state: State<DesktopState>,
    app_id: String,
    range: TimeRange,
    interface: InterfaceKind,
) -> Result<AppDetail, String> {
    state
        .engine
        .get_app_detail(&app_id, range, interface)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_overview(
    state: State<DesktopState>,
    range: TimeRange,
    interface: InterfaceKind,
) -> Result<DashboardOverview, String> {
    state
        .engine
        .get_overview(range, interface)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_rule(
    state: State<DesktopState>,
    req: RuleUpdateRequest,
) -> Result<RuleUpdateResult, String> {
    state
        .engine
        .update_rule(req)
        .map(|(rule, status)| RuleUpdateResult {
            rule,
            enforced: status.enforced,
            message: status.message,
        })
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_capabilities(state: State<DesktopState>) -> SystemCapabilities {
    state.engine.get_capabilities()
}

#[tauri::command]
fn get_settings(state: State<DesktopState>) -> Result<AppSettings, String> {
    state.engine.get_settings().map_err(|e| e.to_string())
}

#[tauri::command]
fn save_settings(
    state: State<DesktopState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    state
        .engine
        .save_settings(settings)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_quota(state: State<DesktopState>) -> Result<QuotaConfig, String> {
    state.engine.get_quota().map_err(|e| e.to_string())
}

#[tauri::command]
fn save_quota(state: State<DesktopState>, quota: QuotaConfig) -> Result<QuotaConfig, String> {
    state.engine.save_quota(quota).map_err(|e| e.to_string())
}

#[tauri::command]
fn seed_demo(state: State<DesktopState>) -> Result<(), String> {
    state.engine.enable_demo_seed().map_err(|e| e.to_string())
}

#[tauri::command]
fn reset_usage(state: State<DesktopState>) -> Result<(), String> {
    state.engine.reset_usage().map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let engine = HyperNetEngine::open_default().expect("Failed to initialize HyperNet engine");
    let poll_engine = engine.clone();

    tauri::Builder::default()
        .manage(DesktopState { engine })
        .setup(move |app| {
            let show = MenuItem::with_id(app, "show", "Open HyperNet", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;

            let _tray = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("HyperNet — Network Usage Monitor")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;

            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    let interval_ms = poll_engine
                        .get_settings()
                        .map(|s| s.poll_interval_ms.clamp(500, 10_000))
                        .unwrap_or(1500);
                    if let Ok(snap) = poll_engine.poll_once() {
                        let _ = handle.emit("hypernet://snapshot", snap);
                    }
                    tokio::time::sleep(Duration::from_millis(interval_ms)).await;
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_apps,
            get_app_detail,
            get_overview,
            update_rule,
            get_capabilities,
            get_settings,
            save_settings,
            get_quota,
            save_quota,
            seed_demo,
            reset_usage,
        ])
        .run(tauri::generate_context!())
        .expect("error while running HyperNet desktop application");
}
