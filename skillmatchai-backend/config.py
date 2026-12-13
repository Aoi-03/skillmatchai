from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    gemini_api_key: str = ""
    groq_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"
    groq_model: str = "llama-3.1-8b-instant"
    cache_ttl_seconds: int = 300
    rate_limit_per_minute: int = 30

    model_config = {"env_file": ".env"}


settings = Settings()
