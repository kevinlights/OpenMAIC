/**
 * Draw Things API Adapter
 *
 * Draw Things 是一个本地运行的 Stable Diffusion 工具，提供图像生成功能。
 * 项目地址：https://github.com/drawthingsai/drawthings
 *
 * 支持的 API 端点（SD WebUI 兼容）：
 * - POST /sdapi/v1/txt2img - 文生图
 * - GET /sdapi/v1/sd-models - 获取模型列表
 * - GET /sdapi/v1/samplers - 获取采样器列表
 * - GET / - 获取当前配置
 *
 * 特点：
 * - 本地运行，无需 API Key
 * - 支持多种 Stable Diffusion 模型
 * - 丰富的参数控制（采样器、步数、CFG scale 等）
 * - 使用 SD WebUI 兼容 API
 */

import type {
  ImageGenerationConfig,
  ImageGenerationOptions,
  ImageGenerationResult,
} from '../types';
import { createLogger } from '@/lib/logger';

const log = createLogger('DrawThingsAdapter');

const DEFAULT_BASE_URL = 'http://127.0.0.1:7860'; // Draw Things 默认端口
const DEFAULT_MODEL = ''; // 使用当前加载的模型
const DEFAULT_STEPS = 20;
const DEFAULT_WIDTH = 512;
const DEFAULT_HEIGHT = 512;
const DEFAULT_SAMPLER = 'Euler a'; // Draw Things 默认采样器
const DEFAULT_CFG_SCALE = 7;

/**
 * Draw Things API 请求参数（SD WebUI 兼容格式）
 */
interface DrawThingsTxt2ImgRequest {
  prompt: string;
  negative_prompt?: string;
  steps?: number;
  width?: number;
  height?: number;
  cfg_scale?: number;
  seed?: number;
  batch_size?: number;
  sampler_name?: string;
  restore_faces?: boolean;
  tiling?: boolean;
}

/**
 * Draw Things API 响应格式（SD WebUI 兼容格式）
 */
interface DrawThingsTxt2ImgResponse {
  images: string[]; // base64 编码的图像
  parameters?: {
    prompt: string;
    negative_prompt?: string;
    steps: number;
    width: number;
    height: number;
    cfg_scale: number;
    seed: number;
    sampler_name: string;
  };
}

/**
 * 将宽高转换为 Draw Things 支持的分辨率
 * 常见分辨率：512, 768, 1024, 1280, 1536 等
 */
function resolveDrawThingsDimensions(
  options: ImageGenerationOptions,
): { width: number; height: number } {
  const w = options.width || DEFAULT_WIDTH;
  const h = options.height || DEFAULT_HEIGHT;
  
  // Draw Things 通常支持 64 的倍数
  const width = Math.round(w / 64) * 64;
  const height = Math.round(h / 64) * 64;
  
  return { width, height };
}

/**
 * 测试 Draw Things 连接性
 * 通过获取模型列表来验证 API 是否可用
 */
export async function testDrawThingsConnectivity(
  config: ImageGenerationConfig,
): Promise<{ success: boolean; message: string }> {
  const baseUrl = config.baseUrl || DEFAULT_BASE_URL;
  
  try {
    // 尝试获取模型列表
    const response = await fetch(`${baseUrl}/sdapi/v1/sd-models`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      if (response.status === 404) {
        return {
          success: false,
          message: 'Draw Things API 未找到，请确认地址是否正确',
        };
      }
      if (response.status === 503) {
        return {
          success: false,
          message: 'Draw Things 服务不可用，可能正在启动或已停止',
        };
      }
      return {
        success: false,
        message: `Draw Things 连接失败 (${response.status})`,
      };
    }

    const models = await response.json();
    
    if (!Array.isArray(models)) {
      return {
        success: false,
        message: 'Draw Things 返回了意外的响应格式',
      };
    }

    if (models.length === 0) {
      return {
        success: false,
        message: 'Draw Things 未加载任何模型',
      };
    }

    return {
      success: true,
      message: `已连接到 Draw Things，当前有 ${models.length} 个可用模型`,
    };
  } catch (err) {
    if (err instanceof TypeError && err.message.includes('fetch')) {
      return {
        success: false,
        message: '无法连接到 Draw Things，请确认服务是否已启动',
      };
    }
    return {
      success: false,
      message: `Draw Things 连接错误：${err}`,
    };
  }
}

/**
 * 使用 Draw Things 生成图像
 * 
 * 使用 SD WebUI 兼容 API: /sdapi/v1/txt2img
 * 参考：https://github.com/AUTOMATIC1111/stable-diffusion-webui/wiki/API
 */
export async function generateWithDrawThings(
  config: ImageGenerationConfig,
  options: ImageGenerationOptions,
): Promise<ImageGenerationResult> {
  const baseUrl = config.baseUrl || DEFAULT_BASE_URL;
  const { width, height } = resolveDrawThingsDimensions(options);

  // 构建符合 SD WebUI API 的请求体
  const requestBody: DrawThingsTxt2ImgRequest = {
    prompt: options.prompt,
    negative_prompt: options.negativePrompt || '',
    steps: DEFAULT_STEPS,
    width,
    height,
    cfg_scale: DEFAULT_CFG_SCALE,
    batch_size: 1,
    sampler_name: DEFAULT_SAMPLER, // 使用 "Euler a"
    restore_faces: false,
  };

  log.info('Draw Things 生成请求:', {
    baseUrl,
    prompt: options.prompt.substring(0, 50) + '...',
    width,
    height,
    steps: DEFAULT_STEPS,
    cfg_scale: DEFAULT_CFG_SCALE,
    sampler_name: DEFAULT_SAMPLER,
  });

  // 使用 SD WebUI 兼容 API 端点
  const response = await fetch(`${baseUrl}/sdapi/v1/txt2img`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errorText = await response.text();
    let errorMessage = `Draw Things 生成失败 (${response.status})`;
    
    try {
      const errorData = JSON.parse(errorText);
      if (errorData.detail) {
        errorMessage += `: ${errorData.detail}`;
      } else if (errorData.message) {
        errorMessage += `: ${errorData.message}`;
      } else if (errorData.error) {
        errorMessage += `: ${errorData.error}`;
      }
    } catch {
      errorMessage += `: ${errorText}`;
    }
    
    log.error('Draw Things 错误响应:', errorText);
    throw new Error(errorMessage);
  }

  const data: DrawThingsTxt2ImgResponse = await response.json();
  log.info('Draw Things 响应:', { 
    imageCount: data.images?.length || 0,
    hasParameters: !!data.parameters,
  });

  // 解析响应
  if (!data.images || data.images.length === 0) {
    throw new Error('Draw Things 返回的图像列表为空');
  }

  // 获取第一张生成的图像（base64）
  const base64Image = data.images[0];

  return {
    base64: base64Image,
    width,
    height,
  };
}

/**
 * 获取 Draw Things 可用的模型列表
 */
export async function getDrawThingsModels(
  baseUrl: string = DEFAULT_BASE_URL,
): Promise<Array<{ id: string; name: string }>> {
  try {
    const response = await fetch(`${baseUrl}/sdapi/v1/sd-models`);
    if (!response.ok) {
      return [];
    }
    
    const models = await response.json();
    return models.map((model: { title: string; model_name: string }) => ({
      id: model.title,
      name: model.model_name || model.title,
    }));
  } catch {
    return [];
  }
}

/**
 * 获取 Draw Things 可用的采样器列表
 */
export async function getDrawThingsSamplers(
  baseUrl: string = DEFAULT_BASE_URL,
): Promise<string[]> {
  try {
    const response = await fetch(`${baseUrl}/sdapi/v1/samplers`);
    if (!response.ok) {
      return [];
    }
    
    const samplers = await response.json();
    return samplers.map((s: { name: string }) => s.name);
  } catch {
    return [];
  }
}
