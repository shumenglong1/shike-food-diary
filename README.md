# shike-food-diary

## 食物秤连接

从「查一查」的营养结果、图鉴的份量换算或拍照核对打开「连接食物秤」。网页只在点击「使用当前重量」时填入克数，随后可用原有流程记入饮食。

| 方式 | 设备条件 |
| --- | --- |
| 标准蓝牙 | Bluetooth SIG Weight Scale Service `0x181D` 的 Weight Measurement `0x2A9D`。标准帧的 SI 单位为每计数 5 g，英制为每计数 0.01 lb。 |
| 自定义蓝牙 | 设备公开服务 UUID 和可读、可通知或可指示的重量特征。支持 UTF-8 重量文本与可设置偏移、字节序和系数的 uint16、int32、float32。 |
| 键盘输出 | 秤在系统配对后能像键盘一样发送重量。在接收框中读取秤的输出，支持带单位的重量文本。 |

如自行开发秤固件，可实现标准服务，或公开自定义服务和重量特征。自定义文本可发送 `180.5 g` 或 `0.1805 kg`。使用十进制小数点，避免千位分隔符。自定义二进制例子是小端 int32 的 `1805`，设置每单位折合 `0.1` 克。

蓝牙直连需要安全上下文、兼容的浏览器和用户授权。能否连接具体型号取决于它公开的协议。仅在厂商 App 内开放的封闭协议需要对应适配。键盘输出模式通过系统配对，不依赖 Web Bluetooth。

[Bluetooth SIG Weight Scale Service](https://www.bluetooth.com/specifications/specs/weight-scale-service-1-0-1/) · [Web Bluetooth 设备选择](https://developer.mozilla.org/en-US/docs/Web/API/Bluetooth/requestDevice)
