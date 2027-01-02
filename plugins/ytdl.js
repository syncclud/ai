// JawadTech

import { fileURLToPath } from 'url';
import { cmd } from '../command.js';
import axios from 'axios';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Pubg } from '../lib/helper.js';

const __filename = fileURLToPath(import.meta.url);

const Jawi1 = "https://xjawadtech.onrender.com";
const Jawi2 = "https://xjawadtech.vercel.app";
const API_KEY = Pubg;

const YTS_API_TIMEOUT = 15000;
const DOC_SIZE_LIMIT_MB = 198;

function getBotName(userConfig) {
    return userConfig?.BOT_NAME || global?.config?.BOT_NAME || "JawadTechX";
}

function toSmallCaps(text) {
    const map = {
        'a': 'ᴀ', 'b': 'ʙ', 'c': 'ᴄ', 'd': 'ᴅ', 'e': 'ᴇ', 'f': 'ғ', 'g': 'ɢ', 'h': 'ʜ', 'i': 'ɪ', 'j': 'ᴊ',
        'k': 'ᴋ', 'l': 'ʟ', 'm': 'ᴍ', 'n': 'ɴ', 'o': 'ᴏ', 'p': 'ᴘ', 'q': 'ǫ', 'r': 'ʀ', 's': 's', 't': 'ᴛ',
        'u': 'ᴜ', 'v': 'ᴠ', 'w': 'ᴡ', 'x': 'x', 'y': 'ʏ', 'z': 'ᴢ'
    };
    return text.split('').map(c => map[c.toLowerCase()] || c).join('');
}

function getVideoId(url) {
    if (!url || typeof url !== 'string') return null;
    const patterns = [
        /(?:youtube\.com\/watch\?.*v=)([a-zA-Z0-9_-]{11})/,
        /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
        /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
        /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
        /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
        /(?:youtube\.com\/v\/)([a-zA-Z0-9_-]{11})/,
        /(?:m\.youtube\.com\/watch\?.*v=)([a-zA-Z0-9_-]{11})/,
        /(?:music\.youtube\.com\/watch\?.*v=)([a-zA-Z0-9_-]{11})/
    ];
    for (const pattern of patterns) {
        const match = url.match(pattern);
        if (match && match[1]) return match[1];
    }
    return null;
}

function sanitizeTitle(title) {
    return String(title || "video").replace(/[\\/:*?"<>|]/g, "_").slice(0, 180);
}

// ============================================
// SEARCH — package first, API fallback
// ============================================
async function searchYouTube(query) {
    try {
        const { default: yts } = await import('yt-search');
        const search = await yts(query);
        const v = search?.videos?.[0];
        if (!v) return null;
        return {
            title: v.title || null,
            url: v.url,
            thumbnail: v.thumbnail || null,
            timestamp: v.timestamp || null,
            views: v.views ?? null,
            author: v.author?.name ? { name: v.author.name } : null,
            videoId: v.videoId || null
        };
    } catch (_) {}

    try {
        const apiUrl = `${Jawi2}/yts?q=${encodeURIComponent(query)}&key=${API_KEY}`;
        const { data } = await axios.get(apiUrl, { timeout: YTS_API_TIMEOUT });
        const r = data?.results?.[0];
        if (!r || !r.url) return null;
        return {
            title: r.title || null,
            url: r.url,
            thumbnail: r.thumbnail || null,
            timestamp: r.timestamp || null,
            views: r.views ?? null,
            author: r.author?.name ? { name: r.author.name } : null,
            videoId: r.videoId || null
        };
    } catch (_) {
        return null;
    }
}

async function getVideoByUrl(url, videoId) {
    try {
        const { default: yts } = await import('yt-search');
        const v = await yts({ videoId });
        if (v) {
            return {
                title: v.title || null,
                url: v.url,
                thumbnail: v.thumbnail || null,
                timestamp: v.timestamp || null,
                views: v.views ?? null,
                author: v.author?.name ? { name: v.author.name } : null,
                videoId: v.videoId || null
            };
        }
    } catch (_) {}

    try {
        const apiUrl = `${Jawi2}/yts?url=${encodeURIComponent(url)}&key=${API_KEY}`;
        const { data } = await axios.get(apiUrl, { timeout: YTS_API_TIMEOUT });
        const r = data?.results?.[0];
        if (r && r.url) {
            return {
                title: r.title || null,
                url: r.url,
                thumbnail: r.thumbnail || null,
                timestamp: r.timestamp || null,
                views: r.views ?? null,
                author: r.author?.name ? { name: r.author.name } : null,
                videoId: r.videoId || null
            };
        }
    } catch (_) {}

    return null;
}

async function getVideoInfo(text) {
    const isUrl = text.startsWith('http://') || text.startsWith('https://');

    if (isUrl) {
        const videoId = getVideoId(text);
        if (!videoId) return { error: "❌ Invalid YouTube URL!" };
        const vid = await getVideoByUrl(text, videoId);
        if (vid) return { vid, url: vid.url };
        return { error: "❌ No results found!" };
    }

    const vid = await searchYouTube(text);
    if (vid) return { vid, url: vid.url };
    return { error: "❌ No results found!" };
}

// ============================================
// AUDIO
// ============================================
async function fetchAudioFrom(base, url) {
    try {
        const apiUrl = `${base}/ytmp3?url=${encodeURIComponent(url)}&key=${API_KEY}`;
        const { data } = await axios.get(apiUrl, { timeout: 30000 });
        const downloadUrl = data?.downloadUrl || data?.download || data?.link;
        const ok = data?.success === true || data?.ok === true || data?.status === true;
        if (ok && downloadUrl) return downloadUrl;
    } catch (_) {}
    return null;
}

async function getAudioUrl(url) {
    const a = await fetchAudioFrom(Jawi1, url);
    if (a) return a;
    return await fetchAudioFrom(Jawi2, url);
}

async function sendAudioDirect(conn, from, mek, vid, titleOverride) {
    const title = titleOverride || vid.title;
    const audioUrl = await getAudioUrl(vid.url);
    if (!audioUrl) return false;

    try {
        await conn.sendMessage(from, {
            audio: { url: audioUrl },
            mimetype: "audio/mpeg",
            fileName: `${title}.mp3`,
            ptt: false
        }, { quoted: mek });
        return true;
    } catch (_) {
        return false;
    }
}

// ============================================
// VIDEO — patient fetch
// ============================================
async function fetchVideoFrom(base, url) {
    const maxAttempts = 4;
    const attemptTimeout = 60000;
    const waitBetweenMs = 5000;
    let lastError = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            const apiUrl = `${base}/ytmp4?url=${encodeURIComponent(url)}&key=${API_KEY}`;
            const { data } = await axios.get(apiUrl, {
                timeout: attemptTimeout,
                headers: { "User-Agent": "Mozilla/5.0" }
            });

            const downloadUrl = data?.downloadUrl || data?.download;
            const ok = data?.success === true || data?.ok === true;

            if (ok && downloadUrl) {
                return {
                    downloadUrl,
                    format: data.format || 'mp4',
                    quality: data.quality || '360p',
                    title: data.title || null
                };
            }
            lastError = new Error('API responded without a download link');
        } catch (e) {
            lastError = e;
        }

        if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, waitBetweenMs));
        }
    }
    throw lastError || new Error('Video API failed after all attempts');
}

async function fetchAndDownloadVideo(url, vid) {
    try {
        const fromJawi1 = await fetchVideoFrom(Jawi1, url);
        return {
            downloadUrl: fromJawi1.downloadUrl,
            format: fromJawi1.format,
            quality: fromJawi1.quality,
            title: fromJawi1.title || vid.title
        };
    } catch (_) {}

    try {
        const fromJawi2 = await fetchVideoFrom(Jawi2, url);
        return {
            downloadUrl: fromJawi2.downloadUrl,
            format: fromJawi2.format,
            quality: fromJawi2.quality,
            title: fromJawi2.title || vid.title
        };
    } catch (_) {}

    return null;
}

// ============================================
// SEND FROM DISK — size-based: ≤198MB video, >198MB document
// Caption: sirf title (no size, no quality, no "document")
// ============================================
async function sendFromDisk(conn, from, mek, tempFile, sizeMB, title, caption, BOT_NAME) {
    const safeTitle = sanitizeTitle(title);
    const isTooBig = sizeMB > DOC_SIZE_LIMIT_MB;

    if (isTooBig) {
        await conn.sendMessage(from, {
            document: { url: tempFile },
            mimetype: "video/mp4",
            fileName: `${safeTitle}.mp4`,
            caption
        }, { quoted: mek });
    } else {
        await conn.sendMessage(from, {
            video: { url: tempFile },
            mimetype: "video/mp4",
            fileName: `${safeTitle}.mp4`,
            caption
        }, { quoted: mek });
    }
}

// ============================================
// CAPTIONS (info cards — search results ke liye)
// ============================================
function buildAudioInfoCaption(vid, BOT_NAME) {
    return `- *AUDIO DOWNLOADER 🎧*
╭━━❐━⪼
┇๏ *Title* - ${vid.title}
┇๏ *Duration* - ${vid.timestamp}
┇๏ *Views* - ${vid.views?.toLocaleString() || 'N/A'}
┇๏ *Author* - ${vid.author?.name || 'Unknown'}
┇๏ *Status* - Downloading...
╰━━❑━⪼
> Powered by ${BOT_NAME}`;
}

function buildVideoInfoCaption(vid, BOT_NAME) {
    return `*🎬 VIDEO DOWNLOADER*

🎞️ *Title:* ${vid.title}
📺 *Channel:* ${vid.author?.name || 'Unknown'}
🕒 *Duration:* ${vid.timestamp}
👀 *Views:* ${vid.views?.toLocaleString() || 'N/A'}

*Status:* Downloading Video...

> Powered by ${BOT_NAME}`;
}

function buildCartoonInfoCaption(vid, BOT_NAME) {
    return `*🧸 CARTOON DOWNLOADER*

🎞️ *Title:* ${vid.title}
📺 *Channel:* ${vid.author?.name || 'Unknown'}
🕒 *Duration:* ${vid.timestamp}

*Status:* Downloading Cartoon...

> Powered by ${BOT_NAME}`;
}

function buildBoxInfoCaption(headerTitle, emoji, vid, BOT_NAME, status) {
    return `*╭┈───〔 ${toSmallCaps(headerTitle)} 〕┈───⊷*
*├▢ ${emoji} Title:* ${vid.title}
*├▢ 📺 Channel:* ${vid.author?.name || 'Unknown'}
*├▢ ⏰ Duration:* ${vid.timestamp}
*├▢ 👀 Views:* ${vid.views?.toLocaleString() || 'N/A'}
*╰───────────────────⊷*
_⚡ ${status}_

> Powered by ${BOT_NAME}`;
}

// ============================================
// COMMAND: PLAY (AUDIO)
// ============================================
cmd({
    pattern: "play",
    alias: ["song"],
    desc: "Download YouTube audio",
    category: "download",
    react: "🎧",
    filename: __filename
}, async (conn, mek, m, { from, text, reply, userConfig }) => {
    try {
        const BOT_NAME = getBotName(userConfig);
        if (!text) return reply("❌ Please provide song name\nExample: .play Shape of You");

        const info = await getVideoInfo(text);
        if (info.error) return reply(info.error);
        const { vid, url } = info;

        await conn.sendMessage(from, {
            image: { url: vid.thumbnail },
            caption: buildAudioInfoCaption(vid, BOT_NAME)
        }, { quoted: mek });

        const ok = await sendAudioDirect(conn, from, mek, { ...vid, url });
        if (!ok) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply("❌ Audio download failed! Try again later.");
        }

        await conn.sendMessage(from, { react: { text: '✅', key: m.key } });
    } catch (err) {
        reply("❌ Error occurred! Please try again later.");
        await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
    }
});

// ============================================
// COMMAND: VIDEO — disk + size check + send
// ============================================
cmd({
    pattern: "video",
    alias: ["ytmp4", "vd"],
    desc: "Download YouTube video",
    category: "download",
    react: "📹",
    filename: __filename
}, async (conn, mek, m, { from, text, reply, userConfig }) => {
    let tempFile = null;
    try {
        const BOT_NAME = getBotName(userConfig);
        if (!text) return reply("🎥 Please provide a video name or link!\n\nExample: `.video Alone Marshmello`");

        const info = await getVideoInfo(text);
        if (info.error) return reply(info.error);
        const { vid, url } = info;

        await conn.sendMessage(from, {
            image: { url: vid.thumbnail },
            caption: buildVideoInfoCaption(vid, BOT_NAME)
        }, { quoted: mek });

        const apiData = await fetchAndDownloadVideo(url, vid);
        if (!apiData?.downloadUrl) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply("❌ Video download failed! Try again later.");
        }

        const title = apiData.title || vid.title;
        const safeTitle = title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 180);

        tempFile = path.join(os.tmpdir(), `video_${Date.now()}.mp4`);

        const fileRes = await axios({
            method: 'GET',
            url: apiData.downloadUrl,
            responseType: 'stream',
            timeout: 300000
        });

        const writer = fs.createWriteStream(tempFile);
        fileRes.data.pipe(writer);

        await new Promise((resolve, reject) => {
            writer.on('finish', resolve);
            writer.on('error', reject);
            fileRes.data.on('error', reject);
        });

        const stats = fs.statSync(tempFile);
        const sizeMB = stats.size / (1024 * 1024);
        const caption = `🎬 *${safeTitle}*`;

        await sendFromDisk(conn, from, mek, tempFile, sizeMB, title, caption, BOT_NAME);

        try {
            if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        } catch {}

        if (global.gc) global.gc();
        tempFile = null;

        await conn.sendMessage(from, { react: { text: '✅', key: m.key } });
    } catch (e) {
        try {
            if (tempFile && fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        } catch {}

        if (global.gc) global.gc();

        await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
        reply("❌ Video download failed! Try again later.");
    }
});

// ============================================
// COMMAND: DRAMA — disk + size check + send
// ============================================
cmd({
    pattern: "drama",
    alias: ["film", "series"],
    desc: "Download drama episode",
    category: "download",
    react: "🎭",
    filename: __filename
}, async (conn, mek, m, { from, text, reply, userConfig }) => {
    let tempFile = null;
    try {
        const BOT_NAME = getBotName(userConfig);
        if (!text) return reply("🎭 Please provide drama name!\n\nExample: `.drama Breaking Bad`");

        const info = await getVideoInfo(`${text} drama`);
        if (info.error) return reply(info.error);
        const { vid, url } = info;

        await conn.sendMessage(from, {
            image: { url: vid.thumbnail },
            caption: buildBoxInfoCaption('Drama Downloader', '🎭', vid, BOT_NAME, 'Downloading Drama...')
        }, { quoted: mek });

        const apiData = await fetchAndDownloadVideo(url, vid);
        if (!apiData?.downloadUrl) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply("❌ Video download failed! Try again later.");
        }

        const title = apiData.title || vid.title;
        const safeTitle = title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 180);

        tempFile = path.join(os.tmpdir(), `drama_${Date.now()}.mp4`);

        const fileRes = await axios({
            method: 'GET',
            url: apiData.downloadUrl,
            responseType: 'stream',
            timeout: 300000
        });

        const writer = fs.createWriteStream(tempFile);
        fileRes.data.pipe(writer);

        await new Promise((resolve, reject) => {
            writer.on('finish', resolve);
            writer.on('error', reject);
            fileRes.data.on('error', reject);
        });

        const stats = fs.statSync(tempFile);
        const sizeMB = stats.size / (1024 * 1024);
        const caption = `🎬 *${safeTitle}*`;

        await sendFromDisk(conn, from, mek, tempFile, sizeMB, title, caption, BOT_NAME);

        try {
            if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        } catch {}

        if (global.gc) global.gc();
        tempFile = null;

        await conn.sendMessage(from, { react: { text: '✅', key: m.key } });
    } catch (e) {
        try {
            if (tempFile && fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        } catch {}

        if (global.gc) global.gc();

        await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
        reply("❌ Error occurred! Please try again later.");
    }
});

// ============================================
// COMMAND: MOVIE — disk + size check + send
// ============================================
cmd({
    pattern: "movie",
    alias: ["film", "mv", "playmovie"],
    desc: "Download full movie",
    category: "download",
    react: "🍿",
    filename: __filename
}, async (conn, mek, m, { from, text, reply, userConfig }) => {
    let tempFile = null;
    try {
        const BOT_NAME = getBotName(userConfig);
        if (!text) return reply("🎬 Please provide a movie name!\n\nExample: `.movie DJ Ganesh Chaturthi`");

        const info = await getVideoInfo(`${text} full movie`);
        if (info.error) return reply(info.error);
        const { vid, url } = info;

        await conn.sendMessage(from, {
            image: { url: vid.thumbnail },
            caption: buildBoxInfoCaption('Movie Downloader', '🍿', vid, BOT_NAME, 'Downloading Movie...')
        }, { quoted: mek });

        const apiData = await fetchAndDownloadVideo(url, vid);
        if (!apiData?.downloadUrl) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply("❌ Video download failed! Try again later.");
        }

        const title = apiData.title || vid.title;
        const safeTitle = title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 180);

        tempFile = path.join(os.tmpdir(), `movie_${Date.now()}.mp4`);

        const fileRes = await axios({
            method: 'GET',
            url: apiData.downloadUrl,
            responseType: 'stream',
            timeout: 300000
        });

        const writer = fs.createWriteStream(tempFile);
        fileRes.data.pipe(writer);

        await new Promise((resolve, reject) => {
            writer.on('finish', resolve);
            writer.on('error', reject);
            fileRes.data.on('error', reject);
        });

        const stats = fs.statSync(tempFile);
        const sizeMB = stats.size / (1024 * 1024);
        const caption = `🍿 *${safeTitle}*`;

        await sendFromDisk(conn, from, mek, tempFile, sizeMB, title, caption, BOT_NAME);

        try {
            if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        } catch {}

        if (global.gc) global.gc();
        tempFile = null;

        await conn.sendMessage(from, { react: { text: '✅', key: m.key } });
    } catch (e) {
        try {
            if (tempFile && fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        } catch {}

        if (global.gc) global.gc();

        await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
        reply("❌ Video download failed! Try again later.");
    }
});

// ============================================
// COMMAND: CARTOON — disk + size check + send
// ============================================
cmd({
    pattern: "cartoon",
    alias: ["toon", "kids"],
    desc: "Download cartoon video",
    category: "download",
    react: "🎨",
    filename: __filename
}, async (conn, mek, m, { from, text, reply, userConfig }) => {
    let tempFile = null;
    try {
        const BOT_NAME = getBotName(userConfig);
        if (!text) return reply("🎨 Please provide cartoon name!\n\nExample: `.cartoon Tom and Jerry`");

        const info = await getVideoInfo(`${text} cartoon`);
        if (info.error) return reply(info.error);
        const { vid, url } = info;

        await conn.sendMessage(from, {
            image: { url: vid.thumbnail },
            caption: buildCartoonInfoCaption(vid, BOT_NAME)
        }, { quoted: mek });

        const apiData = await fetchAndDownloadVideo(url, vid);
        if (!apiData?.downloadUrl) {
            await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
            return reply("❌ Video download failed! Try again later.");
        }

        const title = apiData.title || vid.title;
        const safeTitle = title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 180);

        tempFile = path.join(os.tmpdir(), `cartoon_${Date.now()}.mp4`);

        const fileRes = await axios({
            method: 'GET',
            url: apiData.downloadUrl,
            responseType: 'stream',
            timeout: 300000
        });

        const writer = fs.createWriteStream(tempFile);
        fileRes.data.pipe(writer);

        await new Promise((resolve, reject) => {
            writer.on('finish', resolve);
            writer.on('error', reject);
            fileRes.data.on('error', reject);
        });

        const stats = fs.statSync(tempFile);
        const sizeMB = stats.size / (1024 * 1024);
        const caption = `🧸 *${safeTitle}*`;

        await sendFromDisk(conn, from, mek, tempFile, sizeMB, title, caption, BOT_NAME);

        try {
            if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        } catch {}

        if (global.gc) global.gc();
        tempFile = null;

        await conn.sendMessage(from, { react: { text: '✅', key: m.key } });
    } catch (e) {
        try {
            if (tempFile && fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        } catch {}

        if (global.gc) global.gc();

        await conn.sendMessage(from, { react: { text: '❌', key: m.key } });
        reply("❌ Video download failed! Try again later.");
    }
});

// ============================================
// COMMAND: YTS (SEARCH)
// ============================================
cmd({
    pattern: "yts",
    alias: ["ytsearch", "searchyt"],
    desc: "Search YouTube videos",
    category: "download",
    react: "🔍",
    filename: __filename
}, async (conn, mek, m, { from, text, reply, userConfig }) => {
    try {
        const BOT_NAME = getBotName(userConfig);
        if (!text) return reply("🔍 Please provide a search query.\n\nExample: `.yts Alone Marshmello`");

        let results = null;

        try {
            const { default: yts } = await import('yt-search');
            const s = await yts(text);
            if (s?.videos?.length) results = s.videos.slice(0, 10);
        } catch (_) {}

        if (!results) {
            try {
                const apiUrl = `${Jawi2}/yts?q=${encodeURIComponent(text)}&key=${API_KEY}`;
                const { data } = await axios.get(apiUrl, { timeout: YTS_API_TIMEOUT });
                if (data?.results?.length) {
                    results = data.results.slice(0, 10).map(r => ({
                        title: r.title,
                        url: r.url,
                        thumbnail: r.thumbnail,
                        timestamp: r.timestamp || '-',
                        views: r.views || 0
                    }));
                }
            } catch (_) {}
        }

        if (!results?.length) return reply("❌ No results found!");

        let list = `*╭┈───〔 ${toSmallCaps('YouTube Search')} 〕┈───⊷*\n*┋ 🔍 Query:* ${text}\n*╰───────────────────⊷*\n\n`;

        results.forEach((v, i) => {
            list += `*${i + 1}.* ${v.title}\n`;
            list += `   ⏰ ${v.timestamp} | 👀 ${v.views?.toLocaleString?.() || v.views || 'N/A'}\n`;
            list += `   🔗 ${v.url}\n\n`;
        });

        list += `> Powered by ${BOT_NAME}`;

        await conn.sendMessage(from, {
            image: { url: results[0].thumbnail },
            caption: list
        }, { quoted: mek });

        await conn.sendMessage(from, { react: { text: '✅', key: m.key } });
    } catch (e) {
        reply("❌ Search Failed!");
    }
});
