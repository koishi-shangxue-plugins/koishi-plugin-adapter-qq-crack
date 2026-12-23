# koishi-plugin-adapter-qq-crack 文档

## 本地开发

```bash
git clone https://github.com/koishi-shangxue-plugins/koishi-plugin-adapter-qq-crack.git
cd koishi-plugin-adapter-qq-crack
git checkout docs
yarn install
yarn dev
yarn build
```

## 文档结构

- `/docs` - 文档源文件
- `/docs/.vitepress` - VitePress 配置
- `/docs/markdown` - 各个文档页面

## 对应版本

当前站点说明适配器 1.0.38 的行为。修改 `docs` 分支下的 `docs/` 后，GitHub Actions 会构建 VitePress，并将产物推送到 `gh-pages`。

- [在线文档](https://koishi-shangxue-plugins.github.io/koishi-plugin-adapter-qq-crack/)
- [升级与配置](docs/markdown/guide/config.md)
- [用户资料、回复与媒体](docs/markdown/dev/qq.md)
- [群管理、事件与消息模板](docs/markdown/dev/apis.md)
- [常见问题与错误码](docs/markdown/guide/faq.md)
