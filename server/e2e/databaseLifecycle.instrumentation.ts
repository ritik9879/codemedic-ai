import mysql, { type FieldPacket, type Pool, type PoolConnection, type QueryResult } from "mysql2/promise";

export type DatabaseLifecycleSnapshot = {
  poolCreated: number;
  connectionsAcquired: number;
  connectionsReleased: number;
  activeConnections: number;
  queriesStarted: number;
  queriesCompleted: number;
  pendingQueries: number;
  transactionsStarted: number;
  transactionsCommitted: number;
  transactionsRolledBack: number;
  poolCloseRequested: number;
  poolCloseCompleted: number;
};

type InstrumentedConnection = {
  query<T extends QueryResult>(sql: string, values?: readonly unknown[]): Promise<[T, FieldPacket[]]>;
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
};

export type InstrumentedTestPool = {
  query<T extends QueryResult>(sql: string, values?: readonly unknown[]): Promise<[T, FieldPacket[]]>;
  getConnection(): Promise<InstrumentedConnection>;
  snapshot(): DatabaseLifecycleSnapshot;
  close(): Promise<void>;
};

export function createInstrumentedTestPool(uri: string): InstrumentedTestPool {
  const pool: Pool = mysql.createPool({ uri, waitForConnections: true, connectionLimit: 4, maxIdle: 4, idleTimeout: 500, enableKeepAlive: false, connectTimeout: 5000 });
  const counters: DatabaseLifecycleSnapshot = {
    poolCreated: 1,
    connectionsAcquired: 0,
    connectionsReleased: 0,
    activeConnections: 0,
    queriesStarted: 0,
    queriesCompleted: 0,
    pendingQueries: 0,
    transactionsStarted: 0,
    transactionsCommitted: 0,
    transactionsRolledBack: 0,
    poolCloseRequested: 0,
    poolCloseCompleted: 0,
  };
  let closePromise: Promise<void> | undefined;

  const trackQuery = async <T extends QueryResult>(operation: () => Promise<[T, FieldPacket[]]>): Promise<[T, FieldPacket[]]> => {
    counters.queriesStarted += 1;
    counters.pendingQueries += 1;
    try {
      const result = await operation();
      counters.queriesCompleted += 1;
      return result;
    } finally {
      counters.pendingQueries -= 1;
    }
  };

  const wrapConnection = (connection: PoolConnection): InstrumentedConnection => {
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      counters.connectionsReleased += 1;
      counters.activeConnections -= 1;
      connection.release();
    };
    return {
      query: <T extends QueryResult>(sql: string, values?: readonly unknown[]) => trackQuery(() => connection.query<T>(sql, values as never[])),
      beginTransaction: async () => {
        counters.transactionsStarted += 1;
        await connection.beginTransaction();
      },
      commit: async () => {
        await connection.commit();
        counters.transactionsCommitted += 1;
      },
      rollback: async () => {
        await connection.rollback();
        counters.transactionsRolledBack += 1;
      },
      release,
    };
  };

  return {
    query: <T extends QueryResult>(sql: string, values?: readonly unknown[]) => trackQuery(() => pool.query<T>(sql, values as never[])),
    getConnection: async () => {
      const connection = await pool.getConnection();
      counters.connectionsAcquired += 1;
      counters.activeConnections += 1;
      return wrapConnection(connection);
    },
    snapshot: () => ({ ...counters }),
    close: async () => {
      if (!closePromise) {
        counters.poolCloseRequested += 1;
        closePromise = pool.end().then(() => {
          counters.poolCloseCompleted += 1;
        });
      }
      await closePromise;
    },
  };
}
