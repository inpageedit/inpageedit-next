# 编辑冲突与编辑时间戳

## 目标

快速编辑遇到编辑冲突后，用户无法完成提交：再次提交仍带着旧的 `basetimestamp`，会一直冲突。编辑请求的 `starttimestamp` 取自 `pageInfo.touched`，页面不存在时退回到客户端加载 IPE 时的时间，导致删除后重建、用户页偏好导出等写入被误判为 `pagedeleted`（next#10 的根因）。

## 范围

- 包含：`WikiPage` 取页与编辑请求的时间戳；快速编辑在 `editconflict` / `articleexists` / `pagedeleted` 后的处理；快速差异对冲突的展示。
- 不含：IPE v2；CLI；`reloadSelfInfo` 合并修订顺序的问题；编辑旧版本时的冲突提示方式。

## 决策

1. `WikiPage` 的所有取页查询都带 `curtimestamp`，实例记录本次取页的服务器时间 `fetchedAt`。`edit()` 用 `fetchedAt` 作为 `starttimestamp`，用当前修订的时间戳作为 `basetimestamp`。没有取过页的空白页面（`newBlankPage`）两者都不发送。
   Why：`starttimestamp` 的含义是“开始编辑的时间”，MediaWiki 用它判断编辑期间页面是否被删除。`touched` 是页面最后一次被触碰的时间，缺失页面上则是客户端时钟，两者都不对。
   Rejected：继续用 `touched` 并在页面缺失时补当前客户端时间——客户端时钟与服务器不同步，问题依旧存在。
2. 快速编辑遇到 `editconflict`、`articleexists` 或 `pagedeleted` 时，按原参数（标题和段落）重新取最新版本，并就地更新当前 `WikiPage` 实例（`pageInfo` 与 `fetchedAt`），编辑框中的文本保持不变。随后提示用户页面已被他人修改，之后再次提交会以最新版本为基准。
   Why：就地更新同一个实例，快速差异按钮、未保存检测等所有持有该实例的地方会自动拿到最新版本，不需要逐处替换引用。
3. 冲突后，快速编辑发出 `quick-edit/conflict` 事件。快速差异插件监听该事件，打开“最新版本 → 用户文本”的差异窗口。快速差异未启用时只显示提示。
   Why：快速编辑不依赖快速差异，沿用现有的插件事件解耦方式。差异方向与编辑器内的差异按钮一致，用户看到的就是这次提交会对最新版本做出的改动，包括会抹掉的他人编辑。
4. 移除“忽略警告后改用 `recreate` 重新提交”的逻辑（`dismissWarnings`）。页面是否存在完全以最新快照为准：快照中页面不存在时以 `createonly` 提交，存在时正常编辑。
   Why：有了正确的 `starttimestamp` 并在冲突后刷新快照，删除后重建和他人抢先创建都能按正常流程提交，`recreate` 这个绕路方案就不再需要了。

## 验收

- 用快速删除删掉当前页面，不刷新页面，直接用快速编辑重建：第一次提交即成功。
- 在快速编辑中修改页面，同时在另一个标签页编辑并保存同一页面，然后提交：出现冲突提示和“最新版本 → 我的文本”差异，编辑框内容不变；再次提交成功，结果与差异窗口所示一致。
- 段落编辑发生冲突时，重新获取并对比的是同一段落。
- 他人在用户编辑期间创建了同名页面：出现 `articleexists` 提示和差异，再次提交后成为对该页面的普通编辑。
- 快速重定向和偏好导出发出的编辑请求不带 `starttimestamp` 和 `basetimestamp`；快速编辑发出的 `starttimestamp` 与取页响应中的 `curtimestamp` 一致。
