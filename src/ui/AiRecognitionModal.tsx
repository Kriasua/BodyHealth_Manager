import { useEffect, useRef, useState } from 'react';
import { recognizeFoodWithAi } from '../api/recognitionClient';
import type { ByokConfig, FoodItem } from '../domain/types';
import {
  compressMealImage,
  type CompressedMealImage,
} from '../media/imageCompression';

export interface AiRecognitionResult {
  items: FoodItem[];
  thumbnailDataUrl?: string;
}

interface AiRecognitionModalProps {
  byokConfig: ByokConfig;
  onClose: () => void;
  onRecognized: (result: AiRecognitionResult) => void;
}

export function AiRecognitionModal({
  byokConfig,
  onClose,
  onRecognized,
}: AiRecognitionModalProps) {
  const [selectedImage, setSelectedImage] =
    useState<CompressedMealImage | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [textNote, setTextNote] = useState('');
  const [isCompressing, setIsCompressing] = useState(false);
  const [isRecognizing, setIsRecognizing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset input value so selecting the same file again still triggers onChange
    event.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    setStatusMessage(null);
    setIsCompressing(true);

    try {
      const compressed = await compressMealImage(file);
      setSelectedImage(compressed);
      setSelectedFileName(file.name || '已选照片');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '图片处理失败，请重试'
      );
    } finally {
      setIsCompressing(false);
    }
  }

  function handleRemoveImage() {
    setSelectedImage(null);
    setSelectedFileName('');
    setErrorMessage(null);
  }

  function handleCancelRequest() {
    abortControllerRef.current?.abort();
  }

  function handleCloseModal() {
    abortControllerRef.current?.abort();
    onClose();
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    if (!selectedImage && !textNote.trim()) {
      setErrorMessage('请先拍照、从相册选图或输入文字描述');
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setIsRecognizing(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const outcome = await recognizeFoodWithAi(
        byokConfig,
        {
          imageDataUrl: selectedImage?.uploadDataUrl,
          textNote: textNote.trim() || undefined,
        },
        controller.signal
      );

      if (outcome.ok) {
        onRecognized({
          items: outcome.items,
          thumbnailDataUrl: selectedImage?.thumbnailDataUrl,
        });
        return;
      }

      if (outcome.aborted) {
        setStatusMessage(outcome.message);
      } else {
        setErrorMessage(outcome.message);
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsRecognizing(false);
    }
  }

  const canSubmit =
    !isCompressing &&
    !isRecognizing &&
    (Boolean(selectedImage) || textNote.trim().length > 0);

  return (
    <div className="modal-backdrop">
      <div
        className="modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="AI 识别"
      >
        <div className="modal-header">
          <h2 className="section-title">AI 识别</h2>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleCloseModal}
          >
            关闭
          </button>
        </div>

        <form className="draft-form" onSubmit={handleSubmit}>
          <div className="ai-photo-actions">
            <label className="btn btn-secondary ai-upload-btn">
              <span>拍照识别</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                aria-label="拍照识别"
                disabled={isCompressing || isRecognizing}
                onChange={handleFileChange}
              />
            </label>

            <label className="btn btn-secondary ai-upload-btn">
              <span>从相册选图</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="从相册选图"
                disabled={isCompressing || isRecognizing}
                onChange={handleFileChange}
              />
            </label>
          </div>

          {isCompressing && (
            <div className="ai-status-box" role="status">
              正在压缩图片...
            </div>
          )}

          {selectedImage && (
            <div className="ai-preview-card">
              <img
                src={selectedImage.thumbnailDataUrl}
                alt="待识别餐食照片"
                className="ai-preview-image"
              />
              <div className="ai-preview-meta">
                <span className="ai-preview-name">{selectedFileName}</span>
                <button
                  type="button"
                  className="btn btn-danger-text"
                  onClick={handleRemoveImage}
                  disabled={isRecognizing}
                >
                  移除图片
                </button>
              </div>
            </div>
          )}

          <label className="input-field">
            <span>文字描述或补充说明</span>
            <textarea
              className="ai-note-textarea"
              rows={3}
              value={textNote}
              onChange={(e) => {
                setTextNote(e.target.value);
                setErrorMessage(null);
              }}
              placeholder="例如：一碗牛肉面加一个煎蛋，或补充“少油、米饭只吃了一半”"
              disabled={isRecognizing}
            />
          </label>

          {isRecognizing && (
            <div className="ai-loading-box" role="status">
              <span>正在识别食物营养成分...</span>
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={handleCancelRequest}
              >
                取消
              </button>
            </div>
          )}

          {!isRecognizing && statusMessage && (
            <div className="ai-status-box" role="status">
              {statusMessage}
            </div>
          )}

          {errorMessage && (
            <div className="alert-error" role="alert">
              {errorMessage}
            </div>
          )}

          <div className="modal-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!canSubmit}
            >
              {isRecognizing ? '识别中...' : '开始识别'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
