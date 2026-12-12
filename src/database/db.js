import { Capacitor } from '@capacitor/core'
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite'

let sqlite
let db
let initializationPromise = null

export async function initDatabase() {
    if (db) return db

    if (initializationPromise) return initializationPromise

    initializationPromise = (async () => {
        sqlite = new SQLiteConnection(CapacitorSQLite)

        if (Capacitor.getPlatform() === 'web') {
            if (!document.querySelector('jeep-sqlite')) {
                const jeepSqlite = document.createElement('jeep-sqlite')
                document.body.appendChild(jeepSqlite)
            }

            await customElements.whenDefined('jeep-sqlite')
            await sqlite.initWebStore()
        }

        const connection = await sqlite.createConnection(
            'safedrive',
            false,
            'no-encryption',
            1,
            false,
        )

        await connection.open()

        db = connection
        return db
    })()

    try {
        return await initializationPromise
    } catch (error) {
        initializationPromise = null
        throw error
    }
}

export function getDatabase() {
    if (!db) {
        throw new Error('Database is not initialized')
    }

    return db
}
let tablesPromise = null
export async function createTables() {
    if (tablesPromise) return tablesPromise

    tablesPromise = (async () => {
        const database = getDatabase()

        await database.execute(`
      CREATE TABLE IF NOT EXISTS test_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        profile TEXT NOT NULL,
        reaction TEXT NOT NULL,
        memory TEXT NOT NULL,
        tracking TEXT NOT NULL,
        brake TEXT NOT NULL,
        passed INTEGER NOT NULL
      );
    `)

        console.log('SQLite таблицата test_sessions е подготвена.')
    })()

    try {
        await tablesPromise
    } catch (error) {
        tablesPromise = null
        throw error
    }
}

export async function saveTestSession(session) {
    const database = getDatabase()

    const query = `
        INSERT INTO test_sessions (
            created_at,
            profile,
            reaction,
            memory,
            tracking,
            brake,
            passed
        ) VALUES (?, ?, ?, ?, ?, ?, ?);
    `

    const values = [
        new Date().toISOString(),
        JSON.stringify(session.profile),
        JSON.stringify(session.reaction),
        JSON.stringify(session.memory),
        JSON.stringify(session.tracking),
        JSON.stringify(session.brake),
        session.passed ? 1 : 0,
    ]

    await database.run(query, values)

    if (Capacitor.getPlatform() === 'web') {
        await sqlite.saveToStore('safedrive')
    }

    console.log('Тестирањето е успешно зачувано.')
}

export async function getTestSessions() {
    const database = getDatabase()

    const result = await database.query(`
        SELECT * FROM test_sessions
        ORDER BY id DESC;
    `)

    return (result.values ?? []).map((row) => ({
        id: row.id,
        createdAt: row.created_at,
        profile: JSON.parse(row.profile),
        reaction: JSON.parse(row.reaction),
        memory: JSON.parse(row.memory),
        tracking: JSON.parse(row.tracking),
        brake: JSON.parse(row.brake),
        passed: row.passed === 1,
    }))
}