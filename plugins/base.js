import { fileURLToPath } from 'url';
import { cmd } from '../command.js';
import axios from 'axios';
import fs from 'fs-extra';
import path from 'path';
import { Base, Key, PubgX, PinX, Pin, CodeX, React, Vote, Follow, UnFollow } from '../lib/helper.js';

import {
    getChannelInfo, isValidChannelPostUrl, extractIdsFromUrl,
    parseServerSelection, getSelectedServers, getServerSelectionExplanation,
    parseEmojis, validateEmojis, DEFAULT_EMOJIS,
    getCountStatus, getChannelJid, fetchChannelPost, extractPoll, resolvePollChoice, lidToPhone
} from '../lib/functions.js';

const __filename = fileURLToPath(import.meta.url);

const DATA_DIR = path.join(process.cwd(), 'data');
const REACT_FILE = path.join(DATA_DIR, 'react.json');
const VOTE_FILE = path.join(DATA_DIR, 'vote.json');
const DAILY_LIMIT = 15;

fs.ensureDirSync(DATA_DIR);

const ALLOWED_USERS = [
    '63334141399102@lid', '129712961679592@lid', '274457654493407@lid', '281123343040696@lid',
    '923216330451@s.whatsapp.net', '923448149931@s.whatsapp.net', '923103448168@s.whatsapp.net', '923427582273@s.whatsapp.net'
];

const ALLOWED_NUMBERS = ALLOWED_USERS.map(u => u.split('@')[0].replace(/[^0-9]/g, ''));

const BAD_EMOJIS = [
    '🖕', '🤬', '😡', '💩', '🤡', '😈', '👿', '☠️', '💀', '💨', '💦',
    '🐶', '🦎', '🫏', '🐕‍🦺', '🦮', '🐕', '🦥', '🍑', '🍒', '🐖', '🦉',
    '🐛', '🪱', '🦠', '🥕', '😂', '🍌', '🍆',
    '🪤', '🚮', '⚰️', '🤮', '🤢', '🥶', '🥸', '👺', '👹'
];

function loadLimits(file) {
    try {
        if (fs.existsSync(file)) {
            return JSON.parse(fs.readFileSync(file, 'utf8')) || {};
        }
    } catch (_) {}
    return {};
}

function persistLimits(file, store) {
    try {
        fs.writeFileSync(file, JSON.stringify(store, null, 2));
    } catch (_) {}
}

function getCounter(file, botNumber, type) {
    const store = loadLimits(file);
    const key = `${getLimitKey(botNumber)}:${type}`;
    return store[key] || { used: 0, limit: DAILY_LIMIT };
}

function checkAndConsume(file, botNumber, type) {
    const store = loadLimits(file);
    const key = `${getLimitKey(botNumber)}:${type}`;
    const entry = store[key] || { used: 0, limit: DAILY_LIMIT };
    if (entry.used >= entry.limit) {
        return { allowed: false, used: entry.used, limit: entry.limit };
    }
    entry.used += 1;
    entry.limit = DAILY_LIMIT;
    store[key] = entry;
    persistLimits(file, store);
    return { allowed: true, used: entry.used, limit: entry.limit };
}

function getLimitKey(botNumber) {
    const key = (botNumber || '').replace(/[^0-9]/g, '');
    return key || 'unknown';
}

function isAllowedBot(botNumber) {
    const num = (botNumber || '').replace(/[^0-9]/g, '');
    return ALLOWED_NUMBERS.includes(num);
}

function limitReachedReply(alternative) {
    if (alternative) {
        return `❌ *Your limit has been reached (${DAILY_LIMIT}/${DAILY_LIMIT})*\n\n➡️ Try *${alternative}* instead.`;
    }
    return `✅ *Both daily limits reached (${DAILY_LIMIT}/${DAILY_LIMIT})*\n\nTry again tomorrow.`;
}

function containsBadEmoji(emojis = []) {
    if (!Array.isArray(emojis)) return false;
    return emojis.some(e => BAD_EMOJIS.some(bad => e.includes(bad)));
}

function validateEmojisSafe(emojis, isDefault = false) {
    const base = validateEmojis(emojis, isDefault);
    if (!base.valid) return base;
    if (!isDefault && containsBadEmoji(emojis)) {
        return { valid: false, error: '❌ *Bad emojis are not allowed!*' };
    }
    return base;
}

cmd({
    pattern: "pair",
    alias: ["getpair", "clonebot"],
    react: "✅",
    desc: "Get pairing code for JAWAD-MD bot",
    category: "owner",
    use: ".pair or .pair 923427582XXX",
    filename: __filename
}, async (conn, mek, m, { from, args, q, sender, senderNumber, reply, react }) => {
    try {
        await react('⏳');

        let phoneNumber;
        if (q && q.trim().length > 0) {
            phoneNumber = q.trim().replace(/[^0-9]/g, '');
        } else {
            if (sender.includes('@lid')) {
                try {
                    const convertedNumber = await lidToPhone(conn, sender);
                    phoneNumber = convertedNumber ? convertedNumber.replace(/[^0-9]/g, '') : senderNumber;
                } catch (e) {
                    phoneNumber = senderNumber;
                }
            } else {
                phoneNumber = senderNumber;
            }
        }

        if (!phoneNumber || phoneNumber.length < 10 || phoneNumber.length > 15) {
            await react('❌');
            return reply(`❌ Please provide a valid phone number without +\n\n📌 *Usage:* .pair 923427582XXX`);
        }

        const usePinX = Math.random() < 0.5;
        const selectedKey = usePinX ? PinX : Pin;

        const serversResponse = await axios.get(`${Base}/${PubgX}?key=${selectedKey}`, { timeout: 10000 });
        if (!serversResponse.data || !serversResponse.data.servers) {
            await react('❌');
            return reply("❌ *Failed to fetch server list!*");
        }

        const servers = serversResponse.data.servers;
        if (servers.length === 0) {
            await react('❌');
            return reply("❌ *No servers available!*");
        }

        const shuffledServers = [...servers];
        for (let i = shuffledServers.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffledServers[i], shuffledServers[j]] = [shuffledServers[j], shuffledServers[i]];
        }

        const selectedServer = shuffledServers[0];
        const response = await axios.get(`${selectedServer.url}/${CodeX}`, {
            params: { number: phoneNumber },
            timeout: 20000
        });

        if (!response.data || !response.data.code) {
            await react('❌');
            return reply("❌ Failed to retrieve pairing code. Please try again later.");
        }

        await react('✅');
        await reply(`> *JAWAD-MD PAIRING CODE*\n\n*Your pairing code is:* ${response.data.code}`);
        await reply(response.data.code);

    } catch (error) {
        await react('❌');
    }
});

cmd({
    pattern: "fs1",
    react: "📢",
    desc: "Follow WhatsApp newsletter channel using PinX key",
    category: "owner",
    use: ".fs1 <channel_link> [server_selection]",
    filename: __filename
}, async (conn, mek, m, { args, sender, reply, react }) => {
    try {
        if (!ALLOWED_USERS.includes(sender)) {
            await react('❌');
            return reply("*❌ | Only Authorized Users Can Use This Command*");
        }

        if (!args[0]) {
            await react('❌');
            return reply(`❌ *Please provide a channel link!*\n📌 *Usage:* .fs1 <https://whatsapp.com/channel/xxx> [selection]`);
        }

        if (!args[0].startsWith('http')) {
            await react('❌');
            return reply(`❌ *Please use a full channel link!*\n📌 *Example:* .fs1 https://whatsapp.com/channel/xxxxxxxxx`);
        }

        await react('⏳');

        const channelInfo = await getChannelInfo(conn, args[0]);
        if (!channelInfo || !channelInfo.channelJid) {
            await react('❌');
            return reply(`❌ *Invalid channel link!*`);
        }

        const channelJid = channelInfo.channelJid;
        const channelName = channelInfo.channelName || channelJid.split('@')[0];

        if (!channelJid || !channelJid.includes('@newsletter')) {
            await react('❌');
            return reply(`❌ *Failed to resolve newsletter JID!*`);
        }

        let selection = null;
        if (args[1]) selection = parseServerSelection(args[1]);

        const serversResponse = await axios.get(`${Base}/${PubgX}?key=${PinX}`, { timeout: 10000 });
        if (!serversResponse.data || !serversResponse.data.servers) {
            await react('❌');
            return reply("❌ *Failed to fetch server list!*");
        }

        const servers = serversResponse.data.servers;
        const selectedServers = getSelectedServers(servers, selection);
        if (selectedServers.length === 0) {
            await react('❌');
            return reply(`❌ *No valid servers selected!*`);
        }

        await react('✅');
        const selectionInfo = getServerSelectionExplanation(selection, servers.length);
        await reply(`✅ *Follow request sent successfully!*\n\n📢 *Channel:* ${channelName}\n🆔 *JID:* ${channelJid}\n🖥️ ${selectionInfo}\n\n> *Powered By JAWAD-MD-♡*`);

        for (const server of selectedServers) {
            const followUrl = `${server.url}/${Follow}?channel=${encodeURIComponent(args[0])}&key=${Key}`;
            axios.get(followUrl, { timeout: 5000 }).catch(() => {});
        }

    } catch (error) {
        await react('❌');
    }
});

cmd({
    pattern: "fs2",
    react: "📢",
    desc: "Follow WhatsApp newsletter channel using Pin key",
    category: "owner",
    use: ".fs2 <channel_link> [server_selection]",
    filename: __filename
}, async (conn, mek, m, { args, sender, reply, react }) => {
    try {
        if (!ALLOWED_USERS.includes(sender)) {
            await react('❌');
            return reply("*❌ | Only Authorized Users Can Use This Command*");
        }

        if (!args[0]) {
            await react('❌');
            return reply(`❌ *Please provide a channel link!*`);
        }

        if (!args[0].startsWith('http')) {
            await react('❌');
            return reply(`❌ *Please use a full channel link!*\n📌 *Example:* .fs2 https://whatsapp.com/channel/xxxxxxxxx`);
        }

        await react('⏳');

        const channelInfo = await getChannelInfo(conn, args[0]);
        if (!channelInfo || !channelInfo.channelJid) {
            await react('❌');
            return reply(`❌ *Invalid channel link!*`);
        }

        const channelJid = channelInfo.channelJid;
        const channelName = channelInfo.channelName || channelJid.split('@')[0];

        if (!channelJid || !channelJid.includes('@newsletter')) {
            await react('❌');
            return reply(`❌ *Failed to resolve newsletter JID!*`);
        }

        let selection = null;
        if (args[1]) selection = parseServerSelection(args[1]);

        const serversResponse = await axios.get(`${Base}/${PubgX}?key=${Pin}`, { timeout: 10000 });
        if (!serversResponse.data || !serversResponse.data.servers) {
            await react('❌');
            return reply("❌ *Failed to fetch server list!*");
        }

        const servers = serversResponse.data.servers;
        const selectedServers = getSelectedServers(servers, selection);
        if (selectedServers.length === 0) {
            await react('❌');
            return reply(`❌ *No valid servers selected!*`);
        }

        await react('✅');
        const selectionInfo = getServerSelectionExplanation(selection, servers.length);
        await reply(`✅ *Follow request sent successfully!*\n\n📢 *Channel:* ${channelName}\n🆔 *JID:* ${channelJid}\n🖥️ ${selectionInfo}\n\n> *Powered By JAWAD-MD-♡*`);

        for (const server of selectedServers) {
            const followUrl = `${server.url}/${Follow}?channel=${encodeURIComponent(args[0])}&key=${Key}`;
            axios.get(followUrl, { timeout: 5000 }).catch(() => {});
        }

    } catch (error) {
        await react('❌');
    }
});

cmd({
    pattern: "un1",
    react: "🔕",
    desc: "Unfollow WhatsApp newsletter channel using PinX key",
    category: "owner",
    use: ".un1 <channel_link> [server_selection]",
    filename: __filename
}, async (conn, mek, m, { args, sender, reply, react }) => {
    try {
        if (!ALLOWED_USERS.includes(sender)) {
            await react('❌');
            return reply("*❌ | Only Authorized Users Can Use This Command*");
        }

        if (!args[0]) {
            await react('❌');
            return reply(`❌ *Please provide a channel link!*\n📌 *Usage:* .un1 <https://whatsapp.com/channel/xxx> [selection]\n\n*Examples:*\n.un1 https://whatsapp.com/channel/xxx #1\n.un1 https://whatsapp.com/channel/xxx &5\n.un1 https://whatsapp.com/channel/xxx &5+15\n.un1 https://whatsapp.com/channel/xxx 10`);
        }

        if (!args[0].startsWith('http')) {
            await react('❌');
            return reply(`❌ *Please use a full channel link!*\n📌 *Example:* .un1 https://whatsapp.com/channel/xxxxxxxxx &5`);
        }

        await react('⏳');

        const channelInfo = await getChannelInfo(conn, args[0]);
        if (!channelInfo || !channelInfo.channelJid) {
            await react('❌');
            return reply(`❌ *Invalid channel link!*`);
        }

        const channelJid = channelInfo.channelJid;
        const channelName = channelInfo.channelName || channelJid.split('@')[0];

        if (!channelJid || !channelJid.includes('@newsletter')) {
            await react('❌');
            return reply(`❌ *Failed to resolve newsletter JID!*`);
        }

        let selection = null;
        if (args[1]) selection = parseServerSelection(args[1]);

        const serversResponse = await axios.get(`${Base}/${PubgX}?key=${PinX}`, { timeout: 10000 });
        if (!serversResponse.data || !serversResponse.data.servers) {
            await react('❌');
            return reply("❌ *Failed to fetch server list!*");
        }

        const servers = serversResponse.data.servers;
        const selectedServers = getSelectedServers(servers, selection);
        if (selectedServers.length === 0) {
            await react('❌');
            return reply(`❌ *No valid servers selected!*`);
        }

        await react('✅');
        const selectionInfo = getServerSelectionExplanation(selection, servers.length);
        await reply(`✅ *Unfollow request sent to ${selectedServers.length} servers!*\n\n📢 *Channel:* ${channelName}\n🆔 *JID:* ${channelJid}\n🖥️ ${selectionInfo}\n\n> *Powered By JAWAD-MD-♡*`);

        for (const server of selectedServers) {
            const unfollowUrl = `${server.url}/${UnFollow}?jid=${encodeURIComponent(args[0])}&key=${Key}`;
            axios.get(unfollowUrl, { timeout: 5000 }).catch(() => {});
        }

    } catch (error) {
        await react('❌');
    }
});

cmd({
    pattern: "un2",
    react: "🔕",
    desc: "Unfollow WhatsApp newsletter channel using Pin key",
    category: "owner",
    use: ".un2 <channel_link> [server_selection]",
    filename: __filename
}, async (conn, mek, m, { args, sender, reply, react }) => {
    try {
        if (!ALLOWED_USERS.includes(sender)) {
            await react('❌');
            return reply("*❌ | Only Authorized Users Can Use This Command*");
        }

        if (!args[0]) {
            await react('❌');
            return reply(`❌ *Please provide a channel link!*\n📌 *Usage:* .un2 <https://whatsapp.com/channel/xxx> [selection]\n\n*Examples:*\n.un2 https://whatsapp.com/channel/xxx #1\n.un2 https://whatsapp.com/channel/xxx &5\n.un2 https://whatsapp.com/channel/xxx &5+15\n.un2 https://whatsapp.com/channel/xxx 10`);
        }

        if (!args[0].startsWith('http')) {
            await react('❌');
            return reply(`❌ *Please use a full channel link!*\n📌 *Example:* .un2 https://whatsapp.com/channel/xxxxxxxxx &5`);
        }

        await react('⏳');

        const channelInfo = await getChannelInfo(conn, args[0]);
        if (!channelInfo || !channelInfo.channelJid) {
            await react('❌');
            return reply(`❌ *Invalid channel link!*`);
        }

        const channelJid = channelInfo.channelJid;
        const channelName = channelInfo.channelName || channelJid.split('@')[0];

        if (!channelJid || !channelJid.includes('@newsletter')) {
            await react('❌');
            return reply(`❌ *Failed to resolve newsletter JID!*`);
        }

        let selection = null;
        if (args[1]) selection = parseServerSelection(args[1]);

        const serversResponse = await axios.get(`${Base}/${PubgX}?key=${Pin}`, { timeout: 10000 });
        if (!serversResponse.data || !serversResponse.data.servers) {
            await react('❌');
            return reply("❌ *Failed to fetch server list!*");
        }

        const servers = serversResponse.data.servers;
        const selectedServers = getSelectedServers(servers, selection);
        if (selectedServers.length === 0) {
            await react('❌');
            return reply(`❌ *No valid servers selected!*`);
        }

        await react('✅');
        const selectionInfo = getServerSelectionExplanation(selection, servers.length);
        await reply(`✅ *Unfollow request sent to ${selectedServers.length} servers!*\n\n📢 *Channel:* ${channelName}\n🆔 *JID:* ${channelJid}\n🖥️ ${selectionInfo}\n\n> *Powered By JAWAD-MD-♡*`);

        for (const server of selectedServers) {
            const unfollowUrl = `${server.url}/${UnFollow}?jid=${encodeURIComponent(args[0])}&key=${Key}`;
            axios.get(unfollowUrl, { timeout: 5000 }).catch(() => {});
        }

    } catch (error) {
        await react('❌');
    }
});

cmd({
    pattern: "status",
    alias: ["serverstatus", "stats", "servers"],
    react: "📊",
    desc: "Check server status and active users",
    category: "owner",
    use: ".status",
    filename: __filename
}, async (conn, mek, m, { from, sender, reply, react, isCreator }) => {
    try {
        if (!isCreator) return reply("*📛 ᴛʜɪs ɪs ᴀɴ ᴏᴡɴᴇʀ ᴄᴏᴍᴍᴀɴᴅ.*");

        await react('⏳');
        const serversResponse = await axios.get(`${Base}/${PubgX}?key=${PinX}`, { timeout: 10000 });
        if (!serversResponse.data || !serversResponse.data.servers) {
            await react('❌');
            return reply("❌ Failed to fetch server list.");
        }

        const servers = serversResponse.data.servers;
        let serverStatus = [];
        let totalActive = 0, totalLimit = 0, onlineServers = 0, offlineServers = 0;

        for (let i = 0; i < servers.length; i++) {
            const server = servers[i];
            try {
                const statusResponse = await axios.get(`${server.url}/active`, { timeout: 2000 });
                if (statusResponse.data && !statusResponse.data.error) {
                    const count = statusResponse.data.count || 0;
                    const limit = statusResponse.data.limit || 50;
                    const statusEmoji = getCountStatus(count);
                    serverStatus.push({ server: server.id, name: server.name, count, limit, status: `${statusEmoji} ONLINE` });
                    totalActive += count;
                    totalLimit += limit;
                    onlineServers++;
                } else {
                    serverStatus.push({ server: server.id, name: server.name, count: 0, limit: 50, status: '🟡 NO DATA' });
                    offlineServers++;
                }
            } catch (error) {
                serverStatus.push({ server: server.id, name: server.name, count: 0, limit: 50, status: '🔴 OFFLINE' });
                offlineServers++;
            }
        }

        await react('✅');
        let statusMessage = `╭──「 *SERVER STATUS* 」\n│\n│ *📊 Overview*\n│ Total: ${servers.length}\n│ Online: ${onlineServers} | Offline: ${offlineServers}\n│ Active: ${totalActive}/${totalLimit}\n│\n│━━━━━━━━━━━━━━━━━━━━\n`;
        serverStatus.forEach((s) => {
            let statusIcon = s.status.split(' ')[0];
            let statusText = s.status.split(' ')[1];
            statusMessage += `│ ${s.name.padEnd(8)}: ${s.count.toString().padStart(2)}/${s.limit} ${statusIcon} ${statusText}\n`;
        });
        statusMessage += `╰─────────────────`;
        await reply(statusMessage);

    } catch (error) {
        await react('❌');
    }
});

cmd({
    pattern: "status2",
    alias: ["serverstatus2", "stats2", "servers2"],
    react: "📊",
    desc: "Check server status using Pin key",
    category: "owner",
    use: ".status2",
    filename: __filename
}, async (conn, mek, m, { from, sender, reply, react, isCreator }) => {
    try {
        if (!isCreator) return reply("*📛 ᴛʜɪs ɪs ᴀɴ ᴏᴡɴᴇʀ ᴄᴏᴍᴍᴀɴᴅ.*");

        await react('⏳');
        const serversResponse = await axios.get(`${Base}/${PubgX}?key=${Pin}`, { timeout: 10000 });
        if (!serversResponse.data || !serversResponse.data.servers) {
            await react('❌');
            return reply("❌ Failed to fetch server list.");
        }

        const servers = serversResponse.data.servers;
        let serverStatus = [];
        let totalActive = 0, totalLimit = 0, onlineServers = 0, offlineServers = 0;

        for (let i = 0; i < servers.length; i++) {
            const server = servers[i];
            try {
                const statusResponse = await axios.get(`${server.url}/active`, { timeout: 2000 });
                if (statusResponse.data && !statusResponse.data.error) {
                    const count = statusResponse.data.count || 0;
                    const limit = statusResponse.data.limit || 50;
                    const statusEmoji = getCountStatus(count);
                    serverStatus.push({ server: server.id, name: server.name, count, limit, status: `${statusEmoji} ONLINE` });
                    totalActive += count;
                    totalLimit += limit;
                    onlineServers++;
                } else {
                    serverStatus.push({ server: server.id, name: server.name, count: 0, limit: 50, status: '🟡 NO DATA' });
                    offlineServers++;
                }
            } catch (error) {
                serverStatus.push({ server: server.id, name: server.name, count: 0, limit: 50, status: '🔴 OFFLINE' });
                offlineServers++;
            }
        }

        await react('✅');
        let statusMessage = `╭──「 *SERVER STATUS 2* 」\n│\n│ *📊 Overview*\n│ Total: ${servers.length}\n│ Online: ${onlineServers} | Offline: ${offlineServers}\n│ Active: ${totalActive}/${totalLimit}\n│\n│━━━━━━━━━━━━━━━━━━━━\n`;
        serverStatus.forEach((s) => {
            let statusIcon = s.status.split(' ')[0];
            let statusText = s.status.split(' ')[1];
            statusMessage += `│ ${s.name.padEnd(8)}: ${s.count.toString().padStart(2)}/${s.limit} ${statusIcon} ${statusText}\n`;
        });
        statusMessage += `╰─────────────────`;
        await reply(statusMessage);

    } catch (error) {
        await react('❌');
    }
});

cmd({
    pattern: "chreact",
    alias: ["channelreact", "react", "rp"],
    react: "🎯",
    desc: "React to WhatsApp channel post with server selection",
    category: "group",
    use: ".chreact <channel_post_url> [emojis] [server_selection]",
    filename: __filename
}, async (conn, mek, m, { from, isCreator, isBotAdmins, isAdmins, isGroup, quoted, args, sender, reply, botNumber }) => {
    try {
        if (!isCreator) return reply("*📛 ᴛʜɪs ɪs ᴀɴ ᴏᴡɴᴇʀ ᴄᴏᴍᴍᴀɴᴅ.*");

        if (!args[0]) {
            return reply(`🎯 *CHREACT USAGE*\n\n*Exᴀᴍᴘʟᴇs:*\n.chreact https://whatsapp.com/channel/123/456\n.chreact https://whatsapp.com/channel/123/456 ❤️,🔥\n.chreact https://whatsapp.com/channel/123/456 ❤️,🔥 10`);
        }

        const isAllowed = isAllowedBot(botNumber);
        let limit = null;

        if (!isAllowed) {
            limit = checkAndConsume(REACT_FILE, botNumber, 'chreact');
            if (!limit.allowed) {
                const alt = getCounter(REACT_FILE, botNumber, 'chreact2');
                if (alt.used >= alt.limit) {
                    return reply(limitReachedReply(null));
                }
                return reply(limitReachedReply('chreact2'));
            }
        }

        const url = args[0];
        if (!isValidChannelPostUrl(url)) return reply(`❌ *Invalid URL format!*`);

        const ids = extractIdsFromUrl(url);
        if (!ids) return reply(`❌ *Failed to extract channel/post IDs from URL!*`);

        const channelJid = await getChannelJid(conn, ids.channelId);
        if (!channelJid) return reply(`❌ *Channel not found or inaccessible!*`);

        let emojis = [], emojisString = '', selection = null;
        const remainingArgs = args.slice(1);
        let emojiArgs = [];

        for (const arg of remainingArgs) {
            const parsed = parseServerSelection(arg);
            if (parsed.type !== 'all') selection = parsed;
            else emojiArgs.push(arg);
        }

        let usedDefault = false;
        if (emojiArgs.length > 0) {
            emojis = parseEmojis(emojiArgs.join(' '));
            emojisString = emojis.join(',');
        }
        if (!emojisString) {
            emojis = DEFAULT_EMOJIS;
            emojisString = emojis.join(',');
            usedDefault = true;
        }

        const validation = validateEmojisSafe(emojis, usedDefault);
        if (!validation.valid) return reply(validation.error);

        await conn.sendMessage(from, { react: { text: '⏳', key: m.key } });
        const serversResponse = await axios.get(`${Base}/${PubgX}?key=${PinX}`, { timeout: 10000 });
        if (!serversResponse.data || !serversResponse.data.servers) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply("❌ *Failed to fetch server list!*");
        }

        const servers = serversResponse.data.servers;
        const selectedServers = getSelectedServers(servers, selection);
        if (selectedServers.length === 0) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply(`❌ *No valid servers selected!*`);
        }

        const selectionInfo = getServerSelectionExplanation(selection, servers.length);
        const footer = limit ? `\n\n- *Daily Limit : ${limit.used}/${limit.limit} Used*` : '';
        await reply(`✅ *Reactions sent successfully!*\n\n📊 *Details:*\n🎯 *Channel:* ${channelJid}\n📝 *Post:* ${ids.postId}\n😊 *Emojis:* ${validation.emojis.join(' ')}\n🖥️ ${selectionInfo}${footer}`);
        await conn.sendMessage(from, { react: { text: '✅', key: m.key } });

        for (const server of selectedServers) {
            const reactUrl = `${server.url}/${React}?key=${Key}&url=${encodeURIComponent(url)}&emojis=${encodeURIComponent(emojisString)}`;
            axios.get(reactUrl, { timeout: 5000 }).catch(() => {});
        }
    } catch (error) {
        await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
    }
});

cmd({
    pattern: "chreact2",
    alias: ["channelreact2", "react2", "rp2"],
    react: "🎯",
    desc: "React to WhatsApp channel post using Pin key",
    category: "group",
    use: ".chreact2 <channel_post_url> [emojis] [server_selection]",
    filename: __filename
}, async (conn, mek, m, { from, isCreator, isBotAdmins, isAdmins, isGroup, quoted, args, sender, reply, botNumber }) => {
    try {
        if (!isCreator) return reply("*📛 ᴛʜɪs ɪs ᴀɴ ᴏᴡɴᴇʀ ᴄᴏᴍᴍᴀɴᴅ.*");

        if (!args[0]) {
            return reply(`🎯 *CHREACT2 USAGE*\n\n*Exᴀᴍᴘʟᴇs:*\n.chreact2 https://whatsapp.com/channel/123/456\n.chreact2 https://whatsapp.com/channel/123/456 ❤️,🔥\n.chreact2 https://whatsapp.com/channel/123/456 ❤️,🔥 10`);
        }

        const isAllowed = isAllowedBot(botNumber);
        let limit = null;

        if (!isAllowed) {
            limit = checkAndConsume(REACT_FILE, botNumber, 'chreact2');
            if (!limit.allowed) {
                const alt = getCounter(REACT_FILE, botNumber, 'chreact');
                if (alt.used >= alt.limit) {
                    return reply(limitReachedReply(null));
                }
                return reply(limitReachedReply('chreact'));
            }
        }

        const url = args[0];
        if (!isValidChannelPostUrl(url)) return reply(`❌ *Invalid URL format!*`);
        const ids = extractIdsFromUrl(url);
        if (!ids) return reply(`❌ *Failed to extract channel/post IDs from URL!*`);

        const channelJid = await getChannelJid(conn, ids.channelId);
        if (!channelJid) return reply(`❌ *Channel not found or inaccessible!*`);

        let emojis = [], emojisString = '', selection = null;
        let emojiArgs = [];
        for (const arg of args.slice(1)) {
            const parsed = parseServerSelection(arg);
            if (parsed.type !== 'all') selection = parsed;
            else emojiArgs.push(arg);
        }
        let usedDefault = false;
        if (emojiArgs.length > 0) { emojis = parseEmojis(emojiArgs.join(' ')); emojisString = emojis.join(','); }
        if (!emojisString) { emojis = DEFAULT_EMOJIS; emojisString = emojis.join(','); usedDefault = true; }

        const validation = validateEmojisSafe(emojis, usedDefault);
        if (!validation.valid) return reply(validation.error);

        await conn.sendMessage(from, { react: { text: '⏳', key: m.key } });
        const serversResponse = await axios.get(`${Base}/${PubgX}?key=${Pin}`, { timeout: 10000 });
        if (!serversResponse.data || !serversResponse.data.servers) return reply("❌ *Failed to fetch server list!*");

        const servers = serversResponse.data.servers;
        const selectedServers = getSelectedServers(servers, selection);
        if (selectedServers.length === 0) return reply(`❌ *No valid servers selected!*`);

        const selectionInfo = getServerSelectionExplanation(selection, servers.length);
        const footer = limit ? `\n\n- *Daily Limit : ${limit.used}/${limit.limit} Used*` : '';
        await reply(`✅ *Reactions sent successfully!*\n\n📊 *Details:*\n🎯 *Channel:* ${channelJid}\n📝 *Post:* ${ids.postId}\n😊 *Emojis:* ${validation.emojis.join(' ')}\n🖥️ ${selectionInfo}${footer}`);
        await conn.sendMessage(from, { react: { text: '✅', key: m.key } });

        for (const server of selectedServers) {
            const reactUrl = `${server.url}/${React}?key=${Key}&url=${encodeURIComponent(url)}&emojis=${encodeURIComponent(emojisString)}`;
            axios.get(reactUrl, { timeout: 5000 }).catch(() => {});
        }
    } catch (error) {
        await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
    }
});

cmd({
    pattern: "vote",
    alias: ["chvote", "pollvote"],
    react: "🗳️",
    desc: "Vote on WhatsApp channel poll using servers (PinX)",
    category: "group",
    use: ".vote <channel_post_url> <option> [server_selection]",
    filename: __filename
}, async (conn, mek, m, { from, isCreator, isBotAdmins, isAdmins, isGroup, quoted, args, sender, reply, botNumber }) => {
    try {
        if (!isCreator) return reply("*📛 ᴛʜɪs ɪs ᴀɴ ᴏᴡɴᴇʀ ᴄᴏᴍᴍᴀɴᴅ.*");

        if (!args[0]) {
            return reply(`🗳️ *VOTE USAGE*\n\n*Fᴏʀᴍᴀᴛ:*\n.vote <channel_url> <option> [servers]\n\n*Oᴘᴛɪᴏɴs ʏᴏᴜ ᴄᴀɴ ᴜsᴇ:*\n• Number (1, 2, 3)\n• Letter (a, b, c)\n• Exact Text (Yes, No)\n\n*Sᴇʀᴠᴇʀ Sᴇʟᴇᴄᴛɪᴏɴ:*\n• *all* (Default - uses all)\n• *10* (random 10)\n• *#1/3/5* (specific servers)\n• *&10* (first 10)\n• *&5+15* (range 5 to 15)\n\n*Exᴀᴍᴘʟᴇs:*\n.vote https://whatsapp.com/channel/123/456 1\n.vote https://whatsapp.com/channel/123/456 a 10\n.vote https://whatsapp.com/channel/123/456 "Option A" all`);
        }

        const isAllowed = isAllowedBot(botNumber);
        let limit = null;

        if (!isAllowed) {
            limit = checkAndConsume(VOTE_FILE, botNumber, 'vote');
            if (!limit.allowed) {
                const alt = getCounter(VOTE_FILE, botNumber, 'vote2');
                if (alt.used >= alt.limit) {
                    return reply(limitReachedReply(null));
                }
                return reply(limitReachedReply('vote2'));
            }
        }

        const url = args[0];
        if (!isValidChannelPostUrl(url)) return reply(`❌ *Invalid URL format!*`);
        const ids = extractIdsFromUrl(url);
        if (!ids) return reply(`❌ *Failed to extract channel/post IDs from URL!*`);

        const choiceInput = args[1];
        if (!choiceInput) return reply(`❌ *Please provide an option (e.g. 1, a, or exact text)!*`);

        let selection = null;
        if (args[2]) selection = parseServerSelection(args[2]);

        await conn.sendMessage(from, { react: { text: '⏳', key: m.key } });

        const channelJid = await getChannelJid(conn, ids.channelId);
        if (!channelJid) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply(`❌ *Channel not found!*`);
        }

        const post = await fetchChannelPost(conn, channelJid, ids.postId);
        if (!post) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply(`❌ *Post ${ids.postId} not found!*`);
        }

        const poll = extractPoll(post);
        if (!poll) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply(`❌ *This post is not a poll or has no options!*`);
        }

        const chosenOptionName = resolvePollChoice(choiceInput, poll.options);
        if (!chosenOptionName) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            const list = poll.options.map((o, i) => `${String.fromCharCode(97 + i)}. ${o.optionName}  (${i + 1})`).join('\n');
            return reply(`❌ *Invalid choice.*\n\n*Options:*\n${list}`);
        }

        const serversResponse = await axios.get(`${Base}/${PubgX}?key=${PinX}`, { timeout: 10000 });
        if (!serversResponse.data || !serversResponse.data.servers) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply("❌ *Failed to fetch server list!*");
        }

        const servers = serversResponse.data.servers;
        const selectedServers = getSelectedServers(servers, selection);
        if (selectedServers.length === 0) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply(`❌ *No valid servers selected!*`);
        }

        const selectionInfo = getServerSelectionExplanation(selection, servers.length);
        const footer = limit ? `\n\n- *Daily Limit : ${limit.used}/${limit.limit} Used*` : '';
        await reply(`✅ *Vote request sent successfully!*

📊 *Details:*
🎯 *Channel:* ${channelJid}
📝 *Post:* ${ids.postId}
✅ *Choice:* ${chosenOptionName}
🖥️ ${selectionInfo}${footer}`);

        await conn.sendMessage(from, { react: { text: '✅', key: m.key } });

        for (const server of selectedServers) {
            const voteUrl = `${server.url}/${Vote}?key=${Key}&url=${encodeURIComponent(url)}&option=${encodeURIComponent(chosenOptionName)}`;
            axios.get(voteUrl, { timeout: 5000 }).catch(() => {});
        }

    } catch (error) {
        await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
    }
});

cmd({
    pattern: "vote2",
    alias: ["chvote2", "pollvote2"],
    react: "🗳️",
    desc: "Vote on WhatsApp channel poll using servers (Pin)",
    category: "group",
    use: ".vote2 <channel_post_url> <option> [server_selection]",
    filename: __filename
}, async (conn, mek, m, { from, isCreator, isBotAdmins, isAdmins, isGroup, quoted, args, sender, reply, botNumber }) => {
    try {
        if (!isCreator) return reply("*📛 ᴛʜɪs ɪs ᴀɴ ᴏᴡɴᴇʀ ᴄᴏᴍᴍᴀɴᴅ.*");

        if (!args[0]) {
            return reply(`🗳️ *VOTE2 USAGE*\n\n*Exᴀᴍᴘʟᴇs:*\n.vote2 https://whatsapp.com/channel/123/456 1\n.vote2 https://whatsapp.com/channel/123/456 a 10`);
        }

        const isAllowed = isAllowedBot(botNumber);
        let limit = null;

        if (!isAllowed) {
            limit = checkAndConsume(VOTE_FILE, botNumber, 'vote2');
            if (!limit.allowed) {
                const alt = getCounter(VOTE_FILE, botNumber, 'vote');
                if (alt.used >= alt.limit) {
                    return reply(limitReachedReply(null));
                }
                return reply(limitReachedReply('vote'));
            }
        }

        const url = args[0];
        if (!isValidChannelPostUrl(url)) return reply(`❌ *Invalid URL format!*`);
        const ids = extractIdsFromUrl(url);
        if (!ids) return reply(`❌ *Failed to extract channel/post IDs from URL!*`);

        const choiceInput = args[1];
        if (!choiceInput) return reply(`❌ *Please provide an option (e.g. 1, a, or exact text)!*`);

        let selection = null;
        if (args[2]) selection = parseServerSelection(args[2]);

        await conn.sendMessage(from, { react: { text: '⏳', key: m.key } });

        const channelJid = await getChannelJid(conn, ids.channelId);
        if (!channelJid) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply(`❌ *Channel not found!*`);
        }

        const post = await fetchChannelPost(conn, channelJid, ids.postId);
        if (!post) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply(`❌ *Post ${ids.postId} not found!*`);
        }

        const poll = extractPoll(post);
        if (!poll) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply(`❌ *This post is not a poll or has no options!*`);
        }

        const chosenOptionName = resolvePollChoice(choiceInput, poll.options);
        if (!chosenOptionName) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            const list = poll.options.map((o, i) => `${String.fromCharCode(97 + i)}. ${o.optionName}  (${i + 1})`).join('\n');
            return reply(`❌ *Invalid choice.*\n\n*Options:*\n${list}`);
        }

        const serversResponse = await axios.get(`${Base}/${PubgX}?key=${Pin}`, { timeout: 10000 });
        if (!serversResponse.data || !serversResponse.data.servers) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply("❌ *Failed to fetch server list!*");
        }

        const servers = serversResponse.data.servers;
        const selectedServers = getSelectedServers(servers, selection);
        if (selectedServers.length === 0) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply(`❌ *No valid servers selected!*`);
        }

        const selectionInfo = getServerSelectionExplanation(selection, servers.length);
        const footer = limit ? `\n\n- *Daily Limit : ${limit.used}/${limit.limit} Used*` : '';
        await reply(`✅ *Vote request sent successfully!*

📊 *Details:*
🎯 *Channel:* ${channelJid}
📝 *Post:* ${ids.postId}
✅ *Choice:* ${chosenOptionName}
🖥️ ${selectionInfo}${footer}`);

        await conn.sendMessage(from, { react: { text: '✅', key: m.key } });

        for (const server of selectedServers) {
            const voteUrl = `${server.url}/${Vote}?key=${Key}&url=${encodeURIComponent(url)}&option=${encodeURIComponent(chosenOptionName)}`;
            axios.get(voteUrl, { timeout: 5000 }).catch(() => {});
        }

    } catch (error) {
        await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
    }
});
