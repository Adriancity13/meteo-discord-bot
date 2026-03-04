import http from 'node:http';
import { Client, GatewayIntentBits, Events, EmbedBuilder } from 'discord.js';

// AQUÍ NO PEGAS EL TOKEN DIRECTO.
// Render se lo pasará por variables de entorno.
const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const PORT = Number(process.env.PORT || 3000);

if (!DISCORD_TOKEN) {
  throw new Error('Falta DISCORD_TOKEN (configúralo en Render -> Environment)');
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

// Servidor HTTP simple para que Render tenga un puerto y para /health
http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('ok');
    return;
  }
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('meteo-bot');
}).listen(PORT);

// ----- Helpers de texto/iconos clima -----
function wmoToText(code) {
  const map = new Map([
    [0, 'Despejado'],
    [1, 'Mayormente despejado'],
    [2, 'Parcialmente nublado'],
    [3, 'Nublado'],
    [45, 'Niebla'],
    [48, 'Niebla con escarcha'],
    [51, 'Llovizna ligera'],
    [53, 'Llovizna'],
    [55, 'Llovizna intensa'],
    [61, 'Lluvia ligera'],
    [63, 'Lluvia'],
    [65, 'Lluvia intensa'],
    [71, 'Nieve ligera'],
    [73, 'Nieve'],
    [75, 'Nieve intensa'],
    [80, 'Chubascos ligeros'],
    [81, 'Chubascos'],
    [82, 'Chubascos intensos'],
    [95, 'Tormenta'],
    [96, 'Tormenta con granizo'],
    [99, 'Tormenta fuerte con granizo']
  ]);
  return map.get(code) ?? `Código ${code}`;
}

function wmoToIcon(code) {
  if (code === 0) return '☀️';
  if (code === 1 || code === 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code === 45 || code === 48) return '🌫️';
  if (code >= 51 && code <= 57) return '🌦️';
  if (code >= 61 && code <= 67) return '🌧️';
  if (code >= 71 && code <= 77) return '🌨️';
  if (code >= 80 && code <= 82) return '🌧️';
  if (code >= 95) return '⛈️';
  return '🌡️';
}

// Geocoding: ciudad -> lat/lon usando Nominatim (no requiere API key)
async function geocodeCity(city) {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', city);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', '1');

  const r = await fetch(url, {
    headers: {
      'user-agent': 'meteo-discord-bot/1.0 (educational)'
    }
  });

  if (!r.ok) throw new Error('Geocoding falló');
  const data = await r.json();
  if (!Array.isArray(data) || data.length === 0) return null;

  return {
    name: data[0].display_name,
    lat: Number(data[0].lat),
    lon: Number(data[0].lon)
  };
}

// Previsión 7 días con Open-Meteo
async function getForecast7(lat, lon) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(lat));
  url.searchParams.set('longitude', String(lon));
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
  );
  url.searchParams.set('forecast_days', '7');     // 7 días
  url.searchParams.set('timezone', 'auto');       // necesario al pedir daily [web:6]

  const r = await fetch(url);
  if (!r.ok) throw new Error('Forecast falló');
  return r.json();
}

// Embed para HOY
function buildTodayEmbed(placeName, daily) {
  const i = 0;
  const date = daily.time[i];
  const tmax = Math.round(daily.temperature_2m_max[i]);
  const tmin = Math.round(daily.temperature_2m_min[i]);
  const pop = daily.precipitation_probability_max?.[i] ?? 0;
  const code = daily.weather_code[i];

  return new EmbedBuilder()
    .setTitle(`Tiempo en ${placeName}`)
    .setDescription(`${wmoToIcon(code)} ${wmoToText(code)}`)
    .addFields({
      name: 'Hoy',
      value: `📅 ${date}\n🌡️ ${tmax}° / ${tmin}°\n🌧️ Prob. precipitación: ${pop}%`
    })
    .setColor(0x2b90d9);
}

// Embed para 7 días
function buildWeekEmbed(placeName, daily) {
  const lines = daily.time.slice(0, 7).map((date, i) => {
    const tmax = Math.round(daily.temperature_2m_max[i]);
    const tmin = Math.round(daily.temperature_2m_min[i]);
    const pop = daily.precipitation_probability_max?.[i] ?? 0;
    const code = daily.weather_code[i];
    return `${date}: ${wmoToIcon(code)} ${tmax}°/${tmin}° · 🌧️ ${pop}%`;
  }).join('\n');

  return new EmbedBuilder()
    .setTitle(`Previsión 7 días · ${placeName}`)
    .setDescription(lines)
    .setColor(0x22c55e);
}

// Eventos Discord
client.once(Events.ClientReady, (c) => {
  console.log(`Bot listo como ${c.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  try {
    const city = interaction.options.getString('ciudad', true);
    await interaction.deferReply();

    const place = await geocodeCity(city);
    if (!place) {
      await interaction.editReply(`No encontré "${city}". Prueba "Ciudad, País".`);
      return;
    }

    const data = await getForecast7(place.lat, place.lon);
    const daily = data?.daily;
    if (!daily?.time?.length) {
      await interaction.editReply('No pude obtener la previsión ahora mismo.');
      return;
    }

    if (interaction.commandName === 'tiempo') {
      const embed = buildTodayEmbed(place.name, daily);
      await interaction.editReply({ embeds: [embed] });
      return;
    }

    if (interaction.commandName === 'semana') {
      const embed = buildWeekEmbed(place.name, daily);
      await interaction.editReply({ embeds: [embed] });
      return;
    }
  } catch (err) {
    console.error(err);
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply('Ocurrió un error. Inténtalo de nuevo en un momento.');
    } else {
      await interaction.reply({ content: 'Ocurrió un error. Inténtalo de nuevo.', ephemeral: true });
    }
  }
});

await client.login(DISCORD_TOKEN);
