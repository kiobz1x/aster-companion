use serde::Serialize;
use std::sync::OnceLock;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Default)]
pub struct LolEvent {
    pub id: i64,
    pub name: String,
    pub killer: String,
    pub victim: String,
    pub streak: i64,
    pub result: String,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct LolState {
    pub in_game: bool,
    pub summoner: String,
    pub champion: String,
    pub kills: i64,
    pub deaths: i64,
    pub assists: i64,
    pub game_time_sec: f64,
    pub events: Vec<LolEvent>,
}

fn lol_http() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .no_proxy()
            .danger_accept_invalid_certs(true)
            .connect_timeout(Duration::from_millis(400))
            .timeout(Duration::from_millis(900))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

#[tauri::command]
pub async fn get_lol_state() -> LolState {
    let res = match lol_http()
        .get("https://127.0.0.1:2999/liveclientdata/allgamedata")
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        _ => return LolState::default(),
    };

    let Ok(body) = res.json::<serde_json::Value>().await else {
        return LolState::default();
    };

    let active_name = body["activePlayer"]["riotIdGameName"]
        .as_str()
        .or_else(|| body["activePlayer"]["summonerName"].as_str())
        .unwrap_or("")
        .to_string();

    let mut champion = String::new();
    let mut kills = 0;
    let mut deaths = 0;
    let mut assists = 0;

    if let Some(players) = body["allPlayers"].as_array() {
        for p in players {
            let p_name = p["riotIdGameName"]
                .as_str()
                .or_else(|| p["summonerName"].as_str())
                .unwrap_or("");
            if !active_name.is_empty() && p_name.eq_ignore_ascii_case(&active_name) {
                champion = p["championName"].as_str().unwrap_or("").to_string();
                kills = p["scores"]["kills"].as_i64().unwrap_or(0);
                deaths = p["scores"]["deaths"].as_i64().unwrap_or(0);
                assists = p["scores"]["assists"].as_i64().unwrap_or(0);
                break;
            }
        }
    }

    let game_time_sec = body["gameData"]["gameTime"].as_f64().unwrap_or(0.0);

    let mut events = Vec::new();
    if let Some(arr) = body["events"]["Events"].as_array() {
        for ev in arr.iter().rev().take(12) {
            let name = ev["EventName"].as_str().unwrap_or("").to_string();
            if matches!(
                name.as_str(),
                "FirstBlood"
                    | "Multikill"
                    | "Ace"
                    | "DragonKill"
                    | "BaronKill"
                    | "ChampionKill"
                    | "GameEnd"
            ) {
                events.push(LolEvent {
                    id: ev["EventID"].as_i64().unwrap_or(0),
                    name,
                    killer: ev["KillerName"].as_str().unwrap_or("").to_string(),
                    victim: ev["VictimName"].as_str().unwrap_or("").to_string(),
                    streak: ev["KillStreak"].as_i64().unwrap_or(0),
                    result: ev["Result"].as_str().unwrap_or("").to_string(),
                });
            }
        }
        events.reverse();
    }

    LolState {
        in_game: true,
        summoner: active_name,
        champion,
        kills,
        deaths,
        assists,
        game_time_sec,
        events,
    }
}

/// Detecta jogos populares abertos pelo título da janela ativa (ignorando abas de navegador/vídeo).
#[tauri::command]
pub fn detect_known_game(window_title: String) -> Option<String> {
    let low = window_title.to_lowercase();
    let ignored_containers = [
        "youtube",
        "twitch",
        "google chrome",
        "brave",
        "microsoft edge",
        "vivaldi",
        "mozilla firefox",
        "opera",
        "discord",
        "reddit",
        "wikipedia",
    ];
    if ignored_containers.iter().any(|b| low.contains(b)) {
        return None;
    }
    let known: &[(&str, &str)] = &[
        ("league of legends", "League of Legends"),
        ("valorant", "Valorant"),
        ("counter-strike 2", "Counter-Strike 2"),
        ("minecraft", "Minecraft"),
        ("grand theft auto v", "GTA V"),
        ("cyberpunk 2077", "Cyberpunk 2077"),
        ("elden ring", "Elden Ring"),
        ("hollow knight", "Hollow Knight"),
        ("stardew valley", "Stardew Valley"),
        ("fortnite", "Fortnite"),
        ("rocket league", "Rocket League"),
        ("overwatch", "Overwatch 2"),
        ("terraria", "Terraria"),
        ("roblox", "Roblox"),
        ("dead by daylight", "Dead by Daylight"),
        ("baldur's gate 3", "Baldur's Gate 3"),
        ("palworld", "Palworld"),
        ("apex legends", "Apex Legends"),
    ];
    for (needle, pretty) in known {
        if low.contains(needle) {
            return Some((*pretty).to_string());
        }
    }
    None
}

fn weather_http() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(6))
            .timeout(Duration::from_secs(12))
            .user_agent("Aster-Companion/1.4")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

fn wmo_code_pt(code: i64) -> &'static str {
    match code {
        0 => "céu limpo",
        1 => "quase limpo",
        2 => "parcialmente nublado",
        3 => "nublado",
        45 | 48 => "com neblina",
        51 | 53 | 55 => "garoando",
        61 | 63 | 65 => "chovendo",
        66 | 67 => "chuva congelante",
        71 | 73 | 75 | 77 => "nevando",
        80..=82 => "com pancadas de chuva",
        95 | 96 | 99 => "com tempestade",
        _ => "tempo variável",
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct WeatherReport {
    pub city: String,
    pub temp_c: f64,
    pub feels_like_c: f64,
    pub humidity: i64,
    pub rain_chance: i64,
    pub condition: String,
}

/// Consulta previsão do tempo ao vivo via Open-Meteo (100% grátis, sem API Key).
#[tauri::command]
pub async fn get_weather(city: String) -> Result<WeatherReport, String> {
    let query = city.trim().to_string();
    if query.is_empty() {
        return Err(
            "Informe o nome de uma cidade (ou salve sua cidade em Configurações -> Memória)."
                .into(),
        );
    }

    let geo_res = weather_http()
        .get("https://geocoding-api.open-meteo.com/v1/search")
        .query(&[
            ("name", query.as_str()),
            ("count", "1"),
            ("language", "pt"),
            ("format", "json"),
        ])
        .send()
        .await
        .map_err(|e| format!("Sem conexão para consultar clima: {e}"))?;

    if !geo_res.status().is_success() {
        return Err(format!("Erro buscando cidade (HTTP {}).", geo_res.status()));
    }
    let geo: serde_json::Value = geo_res
        .json()
        .await
        .map_err(|e| format!("Resposta inválida do geocoding: {e}"))?;
    let Some(first) = geo["results"].as_array().and_then(|a| a.first()) else {
        return Err(format!("Não achei a cidade \"{query}\"."));
    };

    let lat = first["latitude"].as_f64().ok_or("Coordenada inválida.")?;
    let lon = first["longitude"].as_f64().ok_or("Coordenada inválida.")?;
    let city_name = first["name"].as_str().unwrap_or(&query).to_string();
    let admin = first["admin1"].as_str().unwrap_or("");
    let full_city = if !admin.is_empty() && !admin.eq_ignore_ascii_case(&city_name) {
        format!("{city_name}, {admin}")
    } else {
        city_name
    };

    let fc_res = weather_http()
        .get("https://api.open-meteo.com/v1/forecast")
        .query(&[
            ("latitude", lat.to_string()),
            ("longitude", lon.to_string()),
            (
                "current",
                "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code".to_string(),
            ),
            ("daily", "precipitation_probability_max".to_string()),
            ("timezone", "auto".to_string()),
            ("forecast_days", "1".to_string()),
        ])
        .send()
        .await
        .map_err(|e| format!("Erro consultando previsão: {e}"))?;

    if !fc_res.status().is_success() {
        return Err(format!(
            "Erro consultando previsão (HTTP {}).",
            fc_res.status()
        ));
    }
    let fc: serde_json::Value = fc_res
        .json()
        .await
        .map_err(|e| format!("Previsão inválida: {e}"))?;
    let cur = &fc["current"];
    let temp_c = cur["temperature_2m"].as_f64().unwrap_or(0.0);
    let feels_like_c = cur["apparent_temperature"].as_f64().unwrap_or(temp_c);
    let humidity = cur["relative_humidity_2m"].as_i64().unwrap_or(0);
    let code = cur["weather_code"].as_i64().unwrap_or(0);
    let rain_chance = fc["daily"]["precipitation_probability_max"]
        .as_array()
        .and_then(|a| a.first())
        .and_then(|v| v.as_i64())
        .unwrap_or(0);

    Ok(WeatherReport {
        city: full_city,
        temp_c,
        feels_like_c,
        humidity,
        rain_chance,
        condition: wmo_code_pt(code).to_string(),
    })
}
