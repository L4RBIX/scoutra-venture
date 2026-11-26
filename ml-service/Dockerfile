FROM python:3.12-slim
ENV PIP_NO_CACHE_DIR=1 PYTHONUNBUFFERED=1 HF_HUB_OFFLINE=1 \
    SCOUTRA_ML_MODEL_PATH=/app/model/ball_v21_ft.pth SCOUTRA_ML_DEVICE=cpu SCOUTRA_ML_STORAGE=/app/storage
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
# put ball_v21_ft.pth in ml-service/model/ before building (it is not in git)
RUN pip install torch==2.15.0 torchvision==0.29.2 --index-url https://download.pytorch.org/whl/cpu && pip install -r requirements.txt
COPY scoutra_ml ./scoutra_ml
COPY model ./model
CMD ["sh", "-c", "uvicorn scoutra_ml.api:app --host 0.0.0.0 --port ${PORT:-8000}"]
