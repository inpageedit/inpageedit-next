import Schema from 'schemastery'

export { Schema }

type Clean<T> = T extends (...args: any[]) => any
  ? T
  : T extends readonly (infer E)[]
    ? Clean<E>[]
    : T extends object
      ? {
          [K in keyof T as string extends K ? never : undefined extends T[K] ? K : never]?: Clean<
            T[K]
          >
        } & {
          [K in keyof T as string extends K ? never : undefined extends T[K] ? never : K]: Clean<
            T[K]
          >
        }
      : T

/**
 * Values a schema produces. Schemastery's object types carry a `string` index signature, which
 * would let any key through `get` / `set` / `watch`: only declared keys are kept, at every depth,
 * and keys whose value may be `undefined` become optional.
 */
export type SchemaOutput<S> = Clean<ReturnType<Schemastery.From<S>>>
