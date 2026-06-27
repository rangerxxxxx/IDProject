# IDProject

一个浏览器端身份证打印工作台。用户上传身份证正反面照片后，工具会自动识别人像面和国徽面，按 A4 页面排版，可添加水印，并导出一页 Word 文档或直接打印。

## 功能

- 上传两张身份证照片
- 自动识别人像面、国徽面，并支持手动切换
- A4 页面实时预览
- 水印文字、不透明度、圆角和卡片尺寸设置
- 导出 `.docx` Word 文件
- 浏览器直接打印

## 本地运行

```bash
npm install
npm run dev
```

打开 `http://127.0.0.1:5173/index.dev.html`。

演示状态可打开 `http://127.0.0.1:5173/index.dev.html?demo=1`，使用的是非真实身份信息的示例图。

## 发布

当前仓库兼容 GitHub Pages 的 `main / root` 发布方式。每次修改源码后运行 `npm run build`，脚本会自动把 `dist/index.html` 和 `dist/assets` 同步到仓库根目录。
