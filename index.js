const {
  Client, GatewayIntentBits, Partials, REST, Routes,
  SlashCommandBuilder, PermissionFlagsBits, AttachmentBuilder
} = require("discord.js");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID || "";
if (!TOKEN || !CLIENT_ID) {
  console.error("Missing DISCORD_TOKEN or CLIENT_ID environment variable.");
  process.exit(1);
}

const DATA_DIR = path.join(__dirname, "data");
const IMAGE_DIR = path.join(DATA_DIR, "images");
const DB_FILE = path.join(DATA_DIR, "responses.json");
fs.mkdirSync(IMAGE_DIR, { recursive: true });
if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, JSON.stringify({ responses: [] }, null, 2));

function loadDB() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, "utf8")); }
  catch { return { responses: [] }; }
}
function saveDB(db) {
  const temp = DB_FILE + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(db, null, 2));
  fs.renameSync(temp, DB_FILE);
}
function cleanTrigger(value) {
  return value.trim().toLowerCase();
}
function safeExt(name) {
  const ext = path.extname(name || "").toLowerCase();
  return [".png", ".jpg", ".jpeg", ".gif", ".webp"].includes(ext) ? ext : ".png";
}
async function saveImage(attachment) {
  if (!attachment) return null;
  if (!attachment.contentType?.startsWith("image/")) throw new Error("Please attach an image file.");
  if (attachment.size > 8 * 1024 * 1024) throw new Error("Image must be 8 MB or smaller.");
  const res = await fetch(attachment.url);
  if (!res.ok) throw new Error("Could not download that image. Try uploading it again.");
  const bytes = Buffer.from(await res.arrayBuffer());
  const filename = crypto.randomUUID() + safeExt(attachment.name);
  fs.writeFileSync(path.join(IMAGE_DIR, filename), bytes);
  return filename;
}
function isManager(interaction) {
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ||
         interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
}
const command = new SlashCommandBuilder()
  .setName("autoresponder")
  .setDescription("Manage keyword auto-responses")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand(s => s.setName("add").setDescription("Add a keyword response")
    .addStringOption(o => o.setName("trigger").setDescription("Word/phrase people will type").setRequired(true).setMaxLength(80))
    .addStringOption(o => o.setName("text").setDescription("Text the bot should send").setRequired(false).setMaxLength(1800))
    .addChannelOption(o => o.setName("channel").setDescription("Limit this response to one channel; leave empty for all channels").setRequired(false))
    .addAttachmentOption(o => o.setName("image").setDescription("Image to send when the trigger is detected").setRequired(false)))
  .addSubcommand(s => s.setName("edit").setDescription("Edit an existing keyword response")
    .addStringOption(o => o.setName("trigger").setDescription("Existing trigger").setRequired(true).setMaxLength(80))
    .addStringOption(o => o.setName("text").setDescription("New response text").setRequired(false).setMaxLength(1800))
    .addChannelOption(o => o.setName("channel").setDescription("New target channel; leave empty to keep current channel").setRequired(false))
    .addAttachmentOption(o => o.setName("image").setDescription("Replace image").setRequired(false)))
  .addSubcommand(s => s.setName("remove").setDescription("Remove a keyword response")
    .addStringOption(o => o.setName("trigger").setDescription("Trigger to remove").setRequired(true).setMaxLength(80)))
  .addSubcommand(s => s.setName("list").setDescription("Show all keyword responses"))
  .addSubcommand(s => s.setName("enable").setDescription("Enable all auto-responses"))
  .addSubcommand(s => s.setName("disable").setDescription("Disable all auto-responses"))
  .addSubcommand(s => s.setName("test").setDescription("Test a keyword response")
    .addStringOption(o => o.setName("trigger").setDescription("Trigger to test").setRequired(true).setMaxLength(80)));

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  partials: [Partials.Channel]
});

async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(TOKEN);
  const body = [command.toJSON()];
  if (GUILD_ID) {
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body });
    console.log("Slash commands registered to test server.");
  } else {
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body });
    console.log("Global slash commands registered (may take a while to appear).");
  }
}

client.once("ready", () => console.log(`Logged in as ${client.user.tag} — Auto-responder is ready.`));

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "autoresponder") return;
  if (!isManager(interaction)) {
    return interaction.reply({ content: "You need **Manage Server** permission to use this command.", ephemeral: true });
  }
  const sub = interaction.options.getSubcommand();
  const db = loadDB();

  try {
    if (sub === "add") {
      const triggerRaw = interaction.options.getString("trigger");
      const trigger = cleanTrigger(triggerRaw);
      const text = interaction.options.getString("text") || "";
      const channel = interaction.options.getChannel("channel");
      const image = interaction.options.getAttachment("image");
      if (!text && !image) return interaction.reply({ content: "Add response text, an image, or both.", ephemeral: true });
      if (db.responses.some(r => r.guildId === interaction.guildId && r.trigger === trigger && r.channelId === (channel?.id || null))) {
        return interaction.reply({ content: "That trigger already exists for this channel scope. Use `/autoresponder edit`.", ephemeral: true });
      }
      const imageFile = await saveImage(image);
      db.responses.push({ id: crypto.randomUUID(), guildId: interaction.guildId, trigger, displayTrigger: triggerRaw.trim(), text, channelId: channel?.id || null, imageFile, enabled: true });
      saveDB(db);
      return interaction.reply({ content: `Added **${triggerRaw.trim()}** ${channel ? `for <#${channel.id}>` : "for all text channels"}${imageFile ? " with an image" : ""}.`, ephemeral: true });
    }

    if (sub === "edit") {
      const trigger = cleanTrigger(interaction.options.getString("trigger"));
      const channel = interaction.options.getChannel("channel");
      const text = interaction.options.getString("text");
      const image = interaction.options.getAttachment("image");
      const item = db.responses.find(r => r.guildId === interaction.guildId && r.trigger === trigger);
      if (!item) return interaction.reply({ content: "Trigger not found. Check `/autoresponder list`.", ephemeral: true });
      if (text !== null) item.text = text;
      if (channel) item.channelId = channel.id;
      if (image) item.imageFile = await saveImage(image);
      saveDB(db);
      return interaction.reply({ content: `Updated **${trigger}**.`, ephemeral: true });
    }

    if (sub === "remove") {
      const trigger = cleanTrigger(interaction.options.getString("trigger"));
      const before = db.responses.length;
      db.responses = db.responses.filter(r => !(r.guildId === interaction.guildId && r.trigger === trigger));
      if (before === db.responses.length) return interaction.reply({ content: "Trigger not found.", ephemeral: true });
      saveDB(db);
      return interaction.reply({ content: `Removed **${trigger}**.`, ephemeral: true });
    }

    if (sub === "list") {
      const rows = db.responses.filter(r => r.guildId === interaction.guildId);
      if (!rows.length) return interaction.reply({ content: "No auto-responses configured yet.", ephemeral: true });
      const output = rows.slice(0, 40).map(r => `• **${r.displayTrigger}** — ${r.channelId ? `<#${r.channelId}>` : "all channels"} — ${r.enabled ? "ON" : "OFF"}${r.imageFile ? " — 🖼️ image" : ""}`).join("\n");
      return interaction.reply({ content: `**Auto-responses (${rows.length})**\n${output}`, ephemeral: true });
    }

    if (sub === "enable" || sub === "disable") {
      for (const r of db.responses) if (r.guildId === interaction.guildId) r.enabled = sub === "enable";
      saveDB(db);
      return interaction.reply({ content: `Auto-responses ${sub === "enable" ? "enabled" : "disabled"} for this server.`, ephemeral: true });
    }

    if (sub === "test") {
      const trigger = cleanTrigger(interaction.options.getString("trigger"));
      const item = db.responses.find(r => r.guildId === interaction.guildId && r.trigger === trigger);
      if (!item) return interaction.reply({ content: "Trigger not found.", ephemeral: true });
      const payload = {};
      if (item.text) payload.content = item.text;
      if (item.imageFile && fs.existsSync(path.join(IMAGE_DIR, item.imageFile))) {
        payload.files = [new AttachmentBuilder(path.join(IMAGE_DIR, item.imageFile))];
      }
      return interaction.reply({ ...payload, ephemeral: false });
    }
  } catch (err) {
    console.error(err);
    const msg = err.message || "Something went wrong.";
    if (interaction.replied || interaction.deferred) return interaction.followUp({ content: msg, ephemeral: true });
    return interaction.reply({ content: msg, ephemeral: true });
  }
});

client.on("messageCreate", async message => {
  if (!message.guild || message.author.bot) return;
  const db = loadDB();
  const content = message.content.toLowerCase();
  const matches = db.responses.filter(r =>
    r.guildId === message.guildId && r.enabled &&
    (!r.channelId || r.channelId === message.channelId) &&
    content.includes(r.trigger)
  );
  if (!matches.length) return;
  // Send each matching response once; avoids duplicate spam for repeated identical rules.
  for (const item of matches.slice(0, 3)) {
    const payload = {};
    if (item.text) payload.content = item.text;
    if (item.imageFile && fs.existsSync(path.join(IMAGE_DIR, item.imageFile))) {
      payload.files = [new AttachmentBuilder(path.join(IMAGE_DIR, item.imageFile))];
    }
    try { await message.channel.send(payload); }
    catch (err) { console.error("Could not send auto-response:", err.message); }
  }
});

client.login(TOKEN);
registerCommands().catch(err => { console.error("Slash command registration failed:", err); process.exit(1); });
