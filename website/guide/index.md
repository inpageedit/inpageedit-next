---
title: 用户指南
---

# InPageEdit 种草指南

::: tip InPageEdit 1.0 即将到来
1.0 是一次不向后兼容的重写，目前处于预发布阶段。了解变化和试用方法，见[1.0 预告](./v1.md)。
:::

<img src="/images/logo/ipe-next-uwu.svg" alt="InPageEdit NEXT Logo" width="360" style="display: block; margin: 0 auto">

## 何谓 InPageEdit NEXT？

[太长不看，快™告诉我怎么安装 →](installation.md)

InPageEdit NEXT 是 InPageEdit 的下一代版本，它基于 TypeScript 重新组织了应用逻辑，提供了更现代的开发体验和更强大的功能。

它与 InPageEdit-v2 相比，更加强大💪🏻！

## 为什么选择 InPageEdit？

### 情景假设

想象一下这个场景……

你打开了 wiki，发现这个条目里有点小问题，让我们点击编辑按钮：

```mermaid
graph TD
    A[🖱️ 点击编辑按钮] --> B[⏳ 等待网页加载]
    B --> C[✏️ 修改一半]
    C --> D[👀 点击预览]
    D --> E[🔄 网页重新加载]
    E --> F[😨 发现问题]
    F --> G[🛠️ 点击编辑模板]
    G --> H[🆕 打开新标签页]
    H --> I[🤯 焦头烂额修改神秘代码]
    I --> J[🔁 重复以上过程?]
    J --> C
    J --> K[🔙 回到最初页面]
    K --> L[😵 我最开始要干嘛来着]
    F --> M[📖 查看帮助文档]
    M --> N[🔍 搜索解决方案]
    N --> O[📺 刷下B站]
    O --> P[😳 哦不对，回来编辑]
    P --> I
    C --> Q[💡 突然想起别的事]
    Q --> R[🧹 处理其他任务]
    R --> S[↩️ 返回编辑]
    S --> C
    E --> T[🚫 完了，WAF拦截了]
    T --> U[😩 改了半天还是不行]
    U --> F
    D --> V[🎨 预览样式不对]
    V --> W[🎯 调整CSS]
    W --> X[🛠️ 更多修改]
    X --> C
    I --> Y[🐛 模板错误扩散]
    Y --> Z[📂 打开另一个模板]
    Z --> AA[🌀 陷入更深层修改]
    AA --> J
    R --> AB[💬 QQ群里有人at我]
    AB --> AC[✍️ 回复消息]
    AC --> R
    N --> AD[🤖 打开 Deepseek]
    AD --> AE[🙋 帮我改一下这个……]
    AE --> AF[😵 这代码也太奇怪了？]
    AF --> L
```

### 一切却能如此……

如果你安装了 InPageEdit，情况是怎么样的呢……

```mermaid
graph TD
    A[📖 打开wiki页面] --> B[🔎 在右下角找到✏️按钮]
    B --> C[⚡ 无需重新加载页面，直接开始 ✍️ 编辑、👀 预览、🔍 查看差异]
    C --> D{🧐 需要修改模板?}
    D -- 是 --> E[🛠️ 从编辑器打开新的编辑器编辑模板]
    D -- 否 --> F[🧩 继续完善内容]
    E --> F
    F --> G[💾 一键保存所有更改]
    G --> H[✅ 编辑完成]
    G --> I[✅ 模板更新]
    G --> J[✅ 样式调整]
    H --> K[🚀 高效完成wiki维护]
    I --> K
    J --> K

```

我们在这里还只是假设了一种使用场景，而 InPageEdit 提供的功能远比“编辑一个 wiki 页面”要多得多！

## 太长不看，告诉我怎么安装？

甭急，我们马上就讲到 → [安装方法](installation.md)
