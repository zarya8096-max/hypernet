use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Path, Query, State};
use axum::http::{header, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use clap::Parser;
use hypernet_core::{
    AppSettings, HyperNetEngine, InterfaceKind, QuotaConfig, RuleUpdateRequest, TimeRange,
};
use rust_embed::Embed;
use serde::{Deserialize, Serialize};
use tokio::sync::broadcast;
use tower_http::cors::CorsLayer;
use tracing::{error, info};

#[derive(Embed)]
#[folder = "../../ui/dist"]
struct UiAssets;

#[derive(Parser, Debug)]
#[command(name = "hypernet-daemon", version, about = "HyperNet cross-platform network usage & app firewall daemon")]
struct Cli {
    #[arg(long, default_value = "127.0.0.1:7420")]
    listen: String,

    #[arg(long)]
    db: Option<PathBuf>,

    #[arg(long, default_value_t = false)]
    demo: bool,
}

#[derive(Clone)]
struct AppState {
    engine: Arc<HyperNetEngine>,
    tx: broadcast::Sender<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RangeQuery {
    range: Option<TimeRange>,
    interface: Option<InterfaceKind>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RuleUpdateResponse {
    rule: hypernet_core::AppRule,
    enforced: bool,
    message: String,
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "hypernet_daemon=info,hypernet_core=info".into()),
        )
        .init();

    let cli = Cli::parse();
    let engine = match cli.db {
        Some(path) => HyperNetEngine::open_at(path),
        None => HyperNetEngine::open_default(),
    }
    .expect("Failed to initialize HyperNet storage");

    if cli.demo {
        let _ = engine.enable_demo_seed();
    }

    let (tx, _) = broadcast::channel::<String>(32);
    let state = AppState {
        engine: engine.clone(),
        tx: tx.clone(),
    };

    // Background polling loop: skips JSON serialization & SQLite read queries when no UI client is attached
    tokio::spawn(async move {
        loop {
            let interval_ms = engine
                .get_settings()
                .map(|s| s.poll_interval_ms.clamp(500, 10_000))
                .unwrap_or(1500);
            if tx.receiver_count() > 0 {
                match engine.poll_once() {
                    Ok(snapshot) => {
                        if let Ok(json) = serde_json::to_string(&snapshot) {
                            let _ = tx.send(json);
                        }
                    }
                    Err(e) => error!("Poll error: {e}"),
                }
            } else if let Err(e) = engine.poll_background_only() {
                error!("Background poll error: {e}");
            }
            tokio::time::sleep(Duration::from_millis(interval_ms)).await;
        }
    });

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/overview", get(get_overview))
        .route("/api/apps", get(get_apps))
        .route("/api/apps/:app_id", get(get_app_detail))
        .route("/api/rules", put(update_rule))
        .route("/api/capabilities", get(get_capabilities))
        .route("/api/settings", get(get_settings).put(save_settings))
        .route("/api/quota", get(get_quota).put(save_quota))
        .route("/api/demo/seed", post(seed_demo))
        .route("/api/usage/reset", post(reset_usage))
        .route("/api/ws", get(ws_handler))
        .fallback(serve_ui)
        .layer(CorsLayer::permissive())
        .with_state(state);

    let addr: SocketAddr = cli.listen.parse().expect("Invalid listen address");
    info!("HyperNet daemon listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Failed to bind listener");
    axum::serve(listener, app).await.expect("Server failed");
}

async fn health() -> impl IntoResponse {
    Json(serde_json::json!({ "ok": true, "service": "hypernet-daemon" }))
}

async fn get_overview(
    State(state): State<AppState>,
    Query(q): Query<RangeQuery>,
) -> Result<Json<hypernet_core::DashboardOverview>, (StatusCode, String)> {
    let range = q.range.unwrap_or(TimeRange::Today);
    let iface = q.interface.unwrap_or(InterfaceKind::All);
    state
        .engine
        .get_overview(range, iface)
        .map(Json)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

async fn get_apps(
    State(state): State<AppState>,
    Query(q): Query<RangeQuery>,
) -> Result<Json<Vec<hypernet_core::AppUsageSummary>>, (StatusCode, String)> {
    let range = q.range.unwrap_or(TimeRange::Today);
    let iface = q.interface.unwrap_or(InterfaceKind::All);
    state
        .engine
        .get_apps(range, iface)
        .map(Json)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

async fn get_app_detail(
    State(state): State<AppState>,
    Path(app_id): Path<String>,
    Query(q): Query<RangeQuery>,
) -> Result<Json<hypernet_core::AppDetail>, (StatusCode, String)> {
    let range = q.range.unwrap_or(TimeRange::Today);
    let iface = q.interface.unwrap_or(InterfaceKind::All);
    state
        .engine
        .get_app_detail(&app_id, range, iface)
        .map(Json)
        .map_err(|e| (StatusCode::NOT_FOUND, e.to_string()))
}

async fn update_rule(
    State(state): State<AppState>,
    Json(req): Json<RuleUpdateRequest>,
) -> Result<Json<RuleUpdateResponse>, (StatusCode, String)> {
    state
        .engine
        .update_rule(req)
        .map(|(rule, status)| {
            Json(RuleUpdateResponse {
                rule,
                enforced: status.enforced,
                message: status.message,
            })
        })
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

async fn get_capabilities(
    State(state): State<AppState>,
) -> Json<hypernet_core::SystemCapabilities> {
    Json(state.engine.get_capabilities())
}

async fn get_settings(
    State(state): State<AppState>,
) -> Result<Json<AppSettings>, (StatusCode, String)> {
    state
        .engine
        .get_settings()
        .map(Json)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

async fn save_settings(
    State(state): State<AppState>,
    Json(settings): Json<AppSettings>,
) -> Result<Json<AppSettings>, (StatusCode, String)> {
    state
        .engine
        .save_settings(settings)
        .map(Json)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

async fn get_quota(
    State(state): State<AppState>,
) -> Result<Json<QuotaConfig>, (StatusCode, String)> {
    state
        .engine
        .get_quota()
        .map(Json)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

async fn save_quota(
    State(state): State<AppState>,
    Json(quota): Json<QuotaConfig>,
) -> Result<Json<QuotaConfig>, (StatusCode, String)> {
    state
        .engine
        .save_quota(quota)
        .map(Json)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

async fn seed_demo(State(state): State<AppState>) -> Result<StatusCode, (StatusCode, String)> {
    state
        .engine
        .enable_demo_seed()
        .map(|_| StatusCode::NO_CONTENT)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

async fn reset_usage(State(state): State<AppState>) -> Result<StatusCode, (StatusCode, String)> {
    state
        .engine
        .reset_usage()
        .map(|_| StatusCode::NO_CONTENT)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
) -> impl IntoResponse {
    ws.on_upgrade(|socket| handle_ws(socket, state))
}

async fn handle_ws(mut socket: WebSocket, state: AppState) {
    if let Ok(snapshot) = state.engine.poll_once() {
        if let Ok(json) = serde_json::to_string(&snapshot) {
            let _ = socket.send(Message::Text(json)).await;
        }
    }
    let mut rx = state.tx.subscribe();
    while let Ok(msg) = rx.recv().await {
        if socket.send(Message::Text(msg)).await.is_err() {
            break;
        }
    }
}

async fn serve_ui(uri: Uri) -> Response {
    let path = uri.path().trim_start_matches('/');
    let asset = if path.is_empty() {
        UiAssets::get("index.html")
    } else {
        UiAssets::get(path).or_else(|| UiAssets::get("index.html"))
    };

    match asset {
        Some(file) => {
            let mime = mime_guess::from_path(if path.is_empty() { "index.html" } else { path })
                .first_or_octet_stream();
            ([(header::CONTENT_TYPE, mime.as_ref())], file.data).into_response()
        }
        None => (StatusCode::NOT_FOUND, "UI bundle not found").into_response(),
    }
}
