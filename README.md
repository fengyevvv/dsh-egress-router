# dsh-egress-router

DeepSeek Harness（DSH）出站分流插件。在 **设置 → 通用 → 出站分流** 中分别选择常规请求和 DeepSeek 模型的线路。可以查看两条线路的检测结果，也可以点击「立即检测」。

**v0.2.0** 适配 DSH `>=0.3.0-rc.5 <0.4.0` 和 Node.js 22 及以上。使用 DSH 0.2.x 时请先查看 [v0.1.3 的兼容范围](https://github.com/fengyevvv/dsh-egress-router/tree/v0.1.3)。

## 选择线路

| 常规模式 | 行为 |
|---|---|
| 全部直连 `direct` | 优先级最高，模型也固定直连 |
| 跟随系统 `system` | 默认。Windows 优先读取系统 HTTP(S) 代理，未检测到时使用启动环境变量。其他平台只读取启动环境变量。两者均无时常规请求直连 |
| 手动代理 `manual` | 填入自己的 HTTP 或 HTTPS 代理地址。支持提供 HTTP 代理的混合端口 |

在「跟随系统」或「手动代理」下，**DeepSeek 模型连接** 有三种选择。

| 模型模式 | 行为 |
|---|---|
| 直连 `direct` | 新安装默认值。只检查直连 |
| 代理 `proxy` | 优先使用高级设置里的独立代理。留空时使用常规代理。没有可用代理时请求会失败 |
| 自动切换 `auto` | 从直连开始，同时检查两条线路。直连连续两次网络故障且代理检测成功时切到代理 |

自动模式下，直连连续三次检测成功且距切换已满 120 秒时切回。若代理连续两次网络故障且直连正常，可以提前切回。两条线路都不可用时保留原线路。切换只影响后续请求，插件不会重发对话或中断现有流。DSH 自身仍可能重试。

**想在直连不稳定时自动切换**，请先设置常规代理或独立代理，再选择「自动切换」并点击「立即检测」。代理软件的分流规则仍决定最终出口。如果它将目标域名设为直连，两条线路可能实际相同。

## 安装、升级和回退

1. 从 [Releases](https://github.com/fengyevvv/dsh-egress-router/releases) 下载对应版本的 ZIP。TGZ 为带 `package/` 目录的插件包。
2. 完全退出 DSH，备份当前 profile 里的插件目录和 `cordis.patch.yml`。升级时保留原有的 profile 配置。
3. 将解压后的 `dsh-egress-router` 目录放在该 profile 的 `node_modules/` 下，确保其中直接包含 `package.json`、`lib/` 和插件自带的 `cordis.patch.yml`。
4. 已通过 bundle 注册或已有 `egress-router` 条目时跳过此步。首次手动安装时，在 profile 的 `cordis.patch.yml` 列表中加入下方条目。若原文件只有 `[]`，用下方内容替换它。
5. 重新启动 DSH，打开「设置 → 通用 → 出站分流」。之后在设置页修改线路即可生效。

```yaml
- insert:
    - id: egress-router
      name: dsh-egress-router
      config:
        mode: system
        modelMode: direct
```

旧配置没有 `modelMode` 时，`keepModelDirect: true` 对应直连，`false` 对应代理。后者需要有效的代理地址。升级不会自动开启双路探测。

**回退**时完全退出 DSH，恢复备份的插件目录和对应的配置条目，再重新启动。请确认旧版与当前 DSH 兼容。需要暂时停用时可在启动前设置环境变量 `DSH_EGRESS_DISABLE=1`。

## 应急直连和高级配置

常规代理健康检查失败时，「应急直连」名单内的域名或具体 IP 可以直连。代理恢复后撤销这部分例外。名单默认为空，其他请求继续遵循常规代理和原有绕过规则。模型独立策略不受应急名单控制。

| 配置字段 | 默认值 | 用途 |
|---|---|---|
| `enabled` | `true` | 插件开关 |
| `proxy`、`modelProxy` | 空 | 手动代理、模型独立代理 |
| `modelIntervalMs` | 30000 | 模型检测间隔，首次网络失败后可提前复检 |
| `modelTimeoutMs` | 5000 | 单次模型检测超时 |
| `cooldownMs` | 120000 | 正常回切前的最短等待时间 |
| `noProxy` | `[]` | 常规请求始终绕过代理的主机 |
| `emergencyDirectHosts` | `[]` | 常规代理故障时额外允许直连的主机 |
| `fallbackToDirect` | `false` | 设为 true 会在常规代理故障时让全部常规请求直连，可能暴露出口 IP |
| `probeUrl` | `https://www.gstatic.com/generate_204` | 通过常规代理检测网络的目标 |
| `probeIntervalMs`、`probeTimeoutMs` | 5000、2500 | 常规检测间隔和超时。间隔为 0 时关闭常规检测 |

配置文件使用毫秒，设置页使用秒。名单支持具体域名和 IP，不支持网段。代理地址保存在 profile 中，请勿填入密码或令牌。

## 检测范围与隐私

- 模型分流仅作用于通过进程全局 Undici dispatcher 发送到 `https://api.deepseek.com` 的请求。自定义接口、显式指定其他 dispatcher 的请求和子进程不受该模型策略控制。
- 插件向 `https://api.deepseek.com/anthropic/v1/messages` 发送不带 API 密钥和对话内容的 HEAD 请求。HTTP 401 表示接口可达，无法据此判断账号权限、余额或长连接稳定性。HTTP 错误不会计为断网。
- 自动模式会同时发起直连和代理探测。直连会向目标暴露出口 IP，代理服务可能看到目标域名和连接时间。需要始终使用代理时请选择固定代理模式。
- 状态接口仅显示线路、代理来源类别、检测耗时和有限的错误码，不返回代理地址或原始异常信息。

## 开发

在仓库根目录运行 `node --test`。测试使用模拟请求，无需真实模型账号。插件无需构建。

[更新记录](./CHANGELOG.md) · [MIT 许可证](./LICENSE)
