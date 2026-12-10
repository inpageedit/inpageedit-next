<!--
  A static likeness of the 0.19 quick-edit window (flat white window, grey footer, plain blue
  buttons), for the spotlight's opening. Pure markup: 0.19 itself is never loaded.
-->
<template>
  <div class="old-win" aria-hidden="true">
    <div class="old-win__head">
      <span>编辑：Example</span>
      <span class="old-win__close">×</span>
    </div>
    <div class="old-win__body">
      <div class="old-win__textarea">
        <div>'''Example''' 是一个示例页面。</div>
        <div>== 简介 ==</div>
        <div>&#123;&#123;Notice&#125;&#125;</div>
        <div>[[File:Example.png|thumb]]</div>
      </div>
      <div class="old-win__summary">摘要：[InPageEdit] 没有编辑摘要</div>
      <div class="old-win__checks">
        <span><i />这是一个小编辑</span>
        <span><i />监视本页</span>
      </div>
    </div>
    <div class="old-win__foot">
      <span class="old-win__btn">取消</span>
      <span class="old-win__btn">差异</span>
      <span class="old-win__btn">预览</span>
      <span class="old-win__btn old-win__btn--primary">保存</span>
    </div>
  </div>
</template>

<style scoped>
.old-win {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #fff;
  color: #111827;
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 0 40px rgba(127, 127, 127, 0.5);
  font:
    13px/1.5 system-ui,
    -apple-system,
    'Segoe UI',
    'PingFang SC',
    'Microsoft YaHei',
    sans-serif;
  text-align: left;
}
.old-win__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 9px 12px;
  border-bottom: 1px solid #e5e7eb;
  font-size: 15px;
  font-weight: 700;
}
.old-win__close {
  color: #6b7280;
  font-size: 20px;
  font-weight: 400;
  line-height: 1;
}
.old-win__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  min-height: 0;
}
.old-win__textarea {
  flex: 1;
  padding: 6px 8px;
  border: 1px solid #a2a9b1;
  font-family: ui-monospace, Menlo, Consolas, monospace;
  font-size: 12px;
  overflow: hidden;
}
.old-win__summary {
  padding: 4px 8px;
  border: 1px solid #a2a9b1;
  color: #6b7280;
}
.old-win__checks {
  display: flex;
  gap: 16px;
}
.old-win__checks i {
  display: inline-block;
  width: 11px;
  height: 11px;
  margin-right: 4px;
  border: 1px solid #72777d;
  vertical-align: -1px;
}
.old-win__foot {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  padding: 9px 12px;
  background: #eaecf0;
  border-top: 1px solid #e5e7eb;
}
.old-win__btn {
  padding: 3px 12px;
  border-radius: 6px;
  background: #fff;
  border: 1px solid #c8ccd1;
}
.old-win__btn--primary {
  background: #3b82f6;
  border-color: #3b82f6;
  color: #fff;
}
</style>
