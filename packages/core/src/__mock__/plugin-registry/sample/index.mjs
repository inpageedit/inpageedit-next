export class PluginSample {
  constructor(ctx) {
    console.info('module-plugin', ctx)
    // Settings without a category: reached only from the plugin store's settings button
    ctx.preferences.define('pluginSample', {
      schema: ctx.Schema.object({
        greeting: ctx.Schema.string().default('Hello'),
        loud: ctx.Schema.boolean().default(false),
      }),
      form: {
        title: 'Plugin sample',
        fields: [
          { key: 'greeting', type: 'text', label: 'Greeting' },
          { key: 'loud', type: 'boolean', label: 'Shout it' },
        ],
      },
    })
    ctx.on('dispose', () => {
      console.info('dispose module-plugin')
    })
  }
}
PluginSample.inject = ['preferences']
