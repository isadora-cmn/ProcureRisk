"""Cliente do Claude compartilhado pelas propostas P2, P3, P5 e P6.

- SDK oficial `anthropic` (opcional: pip install anthropic). Credenciais do ambiente:
  `ant auth login` ou ANTHROPIC_API_KEY. Nunca no repositório.
- Saída estruturada (output_config.format) quando o chamador precisa de JSON.
- Fallback de recusa no servidor ligado por padrão (fallbacks="default").
- Toda falha vira ErroIA: quem chama sempre tem um caminho sem IA (RNF09).
- Nenhum texto de entrada ou saída vai para os logs (RNF04).
"""
from __future__ import annotations

import json
import os
from typing import Any, Protocol

MODELO_PADRAO = "claude-opus-5-5"
BETA_FALLBACK = "server-side-fallback-2026-07-01"


class ErroIA(Exception):
    """A IA não respondeu de forma utilizável (rede, credencial, recusa, limite ou JSON inválido)."""


class Cliente(Protocol):
    def json(self, sistema: str, usuario: str, schema: dict, max_tokens: int = 4000) -> dict: ...

    def texto(self, sistema: str, usuario: str, max_tokens: int = 2000) -> str: ...


class ClienteClaude:
    def __init__(self, modelo: str | None = None, timeout: float | None = None, esforco: str = "low", sdk: Any = None):
        try:
            import anthropic
        except ImportError as e:  # pragma: no cover - depende do ambiente
            raise ErroIA("Pacote 'anthropic' não instalado: rode pip install anthropic.") from e
        self._anthropic = anthropic
        self.modelo = modelo or os.environ.get("PROCURERISK_MODELO") or MODELO_PADRAO
        self.esforco = esforco
        timeout = timeout or float(os.environ.get("PROCURERISK_IA_TIMEOUT_S", "30"))
        self._sdk = sdk or anthropic.Anthropic(timeout=timeout, max_retries=1)

    def _chamar(self, sistema: str, usuario: str, max_tokens: int, formato: dict | None):
        a = self._anthropic
        output_config: dict = {"effort": self.esforco}
        if formato:
            output_config["format"] = formato
        try:
            resp = self._sdk.beta.messages.create(
                model=self.modelo,
                max_tokens=max_tokens,
                system=sistema,
                messages=[{"role": "user", "content": usuario}],
                output_config=output_config,
                betas=[BETA_FALLBACK],
                fallbacks="default",
            )
        except a.AuthenticationError as e:
            raise ErroIA("Credencial da API ausente ou inválida (rode 'ant auth login' ou defina ANTHROPIC_API_KEY).") from e
        except a.RateLimitError as e:
            raise ErroIA("Limite de uso da API atingido; tente mais tarde.") from e
        except a.APITimeoutError as e:
            raise ErroIA("A API demorou demais para responder.") from e
        except a.APIConnectionError as e:
            raise ErroIA("Sem conexão com a API.") from e
        except a.APIStatusError as e:
            raise ErroIA(f"A API respondeu com erro {e.status_code}.") from e
        if resp.stop_reason == "refusal":
            raise ErroIA("O modelo recusou a solicitação.")
        if resp.stop_reason == "max_tokens":
            raise ErroIA("A resposta foi cortada pelo limite de tamanho.")
        texto = next((b.text for b in resp.content if getattr(b, "type", None) == "text"), None)
        if texto is None:
            raise ErroIA("A resposta não trouxe texto.")
        return texto

    def json(self, sistema: str, usuario: str, schema: dict, max_tokens: int = 4000) -> dict:
        texto = self._chamar(sistema, usuario, max_tokens, {"type": "json_schema", "schema": schema})
        try:
            return json.loads(texto)
        except json.JSONDecodeError as e:
            raise ErroIA("A resposta não é um JSON válido.") from e

    def texto(self, sistema: str, usuario: str, max_tokens: int = 2000) -> str:
        return self._chamar(sistema, usuario, max_tokens, None)


def criar_cliente() -> Cliente:
    return ClienteClaude()


def delimitar(rotulo: str, conteudo: str) -> str:
    """Delimita conteúdo não confiável; o prompt de sistema manda tratá-lo só como dado."""
    seguro = conteudo.replace(f"</{rotulo}>", f"</ {rotulo}>")
    return f"<{rotulo}>\n{seguro}\n</{rotulo}>"
