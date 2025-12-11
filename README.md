# WebSerial API 演示

此项目通过 Docker 提供一个带 HTTPS 的 WebSerial 演示界面。容器内使用 Nginx，将 HTTP 自动重定向到 HTTPS，并加载自签名证书，方便在 Chromium 内核浏览器中启用 Web Serial API。
![alt text](images/image.png)

## 1. 仓库文件说明

- `index.html` / `app.js`：Web UI 与 WebSerial 逻辑。
- `Dockerfile`：多阶段构建脚本，生成自签名证书并打包静态文件到 Nginx 镜像中 @Dockerfile#1-36。
- `nginx.conf`：Nginx 配置，负责 HTTP→HTTPS 重定向与证书加载 @nginx.conf#1-40。
- `docker-compose.yml`：Compose 配置，暴露 8080（HTTP）与 8443（HTTPS）端口 @docker-compose.yml#1-9。

## 2. 构建前必须手动修改的值

在构建镜像前，请根据实际环境调整以下参数，确保证书与访问地址一致：

1. **证书使用的局域网 IP**：将 `Dockerfile` 中的 `ARG LAN_IP`（默认 `192.168.1.100`）改成宿主机真实的 LAN IP @Dockerfile#4。
2. **Nginx server_name**：在两个 `server` 块中填入相同的 IP 或主机名，需与证书一致 @nginx.conf#16-27。

若修改 HTTPS 端口映射，也请同步更新文档、防火墙与访问地址。默认映射为 `8080:80` 与 `8443:443` @docker-compose.yml#5-8。

## 3. 前置条件

- Docker Engine 24+（或兼容版本）与 Docker Compose V2。
- 支持 Web Serial API 的 Chromium 内核浏览器（Chrome 89+ / Edge 89+ / Opera 76+）。

## 4. 构建与启动

```bash
# 构建镜像并启动容器
docker compose up --build
```

容器启动后：

1. 在浏览器访问 `https://<LAN_IP>:8443`，将 `<LAN_IP>` 替换为第 2 节配置的 IP。
2. 浏览器会提示自签名证书警告，首次添加例外即可，后续同一设备访问都会被信任。
3. 访问 `http://<LAN_IP>:8080` 会自动跳转到 HTTPS。

## 5. WebSerial UI 使用指南

1. 点击 **连接串口** 按钮，选择串口设备。
2. 使用常用波特率快捷按钮或自定义输入，并根据需求调整数据位、校验位、停止位等参数。
3. 在发送/接收面板中与设备交互，界面内置自动发送、宏命令、筛选、历史记录、导出与波形可视化等功能。

## 6. 常见问题排查

- **证书不被信任**：确保 Dockerfile 与 `nginx.conf` 内的 IP 完全一致，修改后重新执行 `docker compose up --build`。
- **端口占用**：修改 `docker-compose.yml` 中的端口映射，并确认防火墙已放行新端口。
- **找不到串口设备**：请使用受支持的浏览器，并确认宿主机已安装对应串口驱动。

## 7. 可选方案：Caddy

若偏好使用 Caddy，可改用其容器镜像并利用内置自签名证书功能。但仍需手动配置局域网 IP，以便局域网访问时证书匹配。
