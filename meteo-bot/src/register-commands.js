import { REST, Routes, SlashCommandBuilder } from 'discord.js';

const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

if (!DISCORD_TOKEN) throw new Error('Falta DISCORD_TOKEN');
if (!CLIENT_ID) throw new Error('Falta CLIENT_ID');
if (!GUILD_ID) throw new Error('Falta GUILD_ID');

const commands = [
  new SlashCommandBuilder()
    .setName('tiempo')
    .setDescription('Muestra el tiempo de hoy para una ciudad.')
    .addStringOption(o =>
      o.setName('ciudad')
       .setDescription('Ej: Madrid, España')
       .setRequired(true)
    ),
  new SlashCommandBuilder()
    .setName('semana')
    .setDescription('Muestra la previsión de 7 días para una ciudad.')
    .addStringOption(o =>
      o.setName('ciudad')
       .setDescription('Ej: Madrid, España')
       .setRequired(true)
    )
].map(c => c.toJSON());

const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);

// Los registramos en TU servidor (guild commands) para que aparezcan rápido. [web:45]
await rest.put(
  Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
  { body: commands }
);

console.log('Comandos /tiempo y /semana registrados en la guild.');
