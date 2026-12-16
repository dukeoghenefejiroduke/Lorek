import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';

let db = null;
const WEB_DB_KEY = '@lorek_web_sqlite_fallback';

const readWebStore = () => {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            const raw = window.localStorage.getItem(WEB_DB_KEY);
            if (raw) return JSON.parse(raw);
        }
    } catch {
        // Ignore storage errors
    }
    return { sync_queue: [], lessons: [], downloaded_language_packs: [], downloaded_lesson_packs: [] };
};

const writeWebStore = (store) => {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(WEB_DB_KEY, JSON.stringify(store));
        }
    } catch {
        // Ignore storage errors
    }
};

const webFallbackDb = {
    async execAsync() {
        return;
    },
    async runAsync(sql = '', params = []) {
        const lower = String(sql).toLowerCase();
        const store = readWebStore();
        if (lower.includes('downloaded_language_packs')) {
            const [code, name, uri, version] = params;
            store.downloaded_language_packs = (store.downloaded_language_packs || []).filter((r) => r.code !== code);
            store.downloaded_language_packs.push({ code, name, uri, version });
            writeWebStore(store);
        } else if (lower.includes('sync_queue') && lower.includes('delete')) {
            store.sync_queue = [];
            writeWebStore(store);
        }
        return { changes: 0, lastInsertRowId: 0 };
    },
    async getAllAsync(sql = '') {
        const lower = String(sql).toLowerCase();
        const store = readWebStore();
        if (lower.includes('downloaded_language_packs')) {
            return store.downloaded_language_packs || [];
        }
        if (lower.includes('downloaded_lesson_packs')) {
            return store.downloaded_lesson_packs || [];
        }
        if (lower.includes('sync_queue')) {
            return store.sync_queue || [];
        }
        if (lower.includes('lessons')) {
            return store.lessons || [];
        }
        return [];
    },
    async getFirstAsync(sql = '') {
        const rows = await webFallbackDb.getAllAsync(sql);
        return rows.length > 0 ? rows[0] : null;
    },
    async closeAsync() {
        return;
    }
};

const getDb = () => {
    if (Platform.OS === 'web') {
        return webFallbackDb;
    }
    if (!db) {
        try {
            const opened = SQLite.openDatabaseSync('lorek.db');
            db = opened && typeof opened.getAllAsync === 'function' ? opened : webFallbackDb;
        } catch (error) {
            console.warn('Failed to open database synchronously, falling back:', error);
            db = webFallbackDb;
        }
    }
    return db;
};

export const initDb = async () => {
    try {
        const database = getDb();
        if (database && typeof database.execAsync === 'function') {
            await database.execAsync(`
                CREATE TABLE IF NOT EXISTS sync_queue (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    client_event_id TEXT NOT NULL UNIQUE,
                    method TEXT NOT NULL,
                    url TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    client_version TEXT,
                    occurred_at DATETIME,
                    synced INTEGER DEFAULT 0,
                    retry_count INTEGER DEFAULT 0,
                    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
                );
                CREATE TABLE IF NOT EXISTS lessons (
                    id TEXT PRIMARY KEY,
                    data TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS downloaded_language_packs (
                    code TEXT PRIMARY KEY,
                    name TEXT,
                    uri TEXT,
                    version TEXT
                );
            `);
        }
    } catch (error) {
        console.warn('Database initialization warning:', error);
    }
};

const dbProxy = new Proxy({}, {
    get(target, prop) {
        const database = getDb();
        if (database && typeof database[prop] === 'function') {
            return database[prop].bind(database);
        }
        if (typeof webFallbackDb[prop] === 'function') {
            return webFallbackDb[prop].bind(webFallbackDb);
        }
        return database?.[prop];
    }
});

export default dbProxy;
