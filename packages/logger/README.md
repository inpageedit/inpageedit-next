# @inpageedit/logger

Flexible, Extensible Console Logger with Colored Labels and Hierarchical Loggers.

Features:

- Level control (debug < log < info < warn < error < silent)
- Custom dynamic levels
- Hierarchical grouping: `logger('sub')`
- Per-group level overrides
- Deterministic color assignment for names & groups
- Styled name badge & group labels

## Usage

```ts
import { createLogger, Logger, LoggerLevel } from '@inpageedit/logger'

const logger = createLogger({ name: 'MyApp', level: LoggerLevel.debug })
// Or
const logger = new Logger({ name: 'MyApp', level: LoggerLevel.debug })

// normal usage
logger.info('Application started')

// create sub-logger group
const apiLogger = logger.group('API', { color: '#f59e0b' })
apiLogger.warn('Deprecated API endpoint used')
// or one-liner
logger('API').error('This is a error from API')

// define custom level
declare module '@inpageedit/logger' {
  interface Logger {
    success: (...args: any[]) => void
  }
}
logger.defineLevel('success', { level: LoggerLevel.info, label: '✅', method: 'info' })
logger.success('User created successfully')
```

## Group levels

Every logger in a tree shares one root level. Setting `level` on a group overrides it for that
group and its sub-groups only; `resetLevel()` drops the override so the group follows its
ancestors again.

```ts
const logger = createLogger({ name: 'MyApp', level: LoggerLevel.warn })

logger('quickEdit').level = LoggerLevel.debug
logger('quickEdit').debug('shown') // override applies to the group…
logger('quickEdit')('diff').debug('shown') // …and to its sub-groups
logger('API').debug('hidden') // other groups follow the root level

logger('quickEdit').resetLevel() // back to the root level
logger.level = LoggerLevel.info // on the root logger, `level` sets the root level
```

---

> MIT License
>
> Copyright (c) 2025 dragon-fish
