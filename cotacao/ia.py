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


class _ErroNuncaLancado(Exception):
    """Com um SDK dublê, os erros do pacote anthropic não existem: nenhum except casa por engano."""


class _ErrosDoDuble:
    AuthenticationError = RateLimitError = APITimeoutError = APIConnectionError = APIStatusError = _ErroNuncaLancado


class ClienteClaude:
    def __init__(self, modelo: str | None = None, timeout: float | None = None, esforco: str = "low", sdk: Any = None):
        self.modelo = modelo or os.environ.get("PROCURERISK_MODELO") or MODELO_PADRAO
        self.esforco = esforco
        if sdk is not None:  # dublê nos testes: não depende do pacote opcional
            self._anthropic, self._sdk = _ErrosDoDuble, sdk
            return
        try:
            import anthropic
        except ImportError as e:  # pragma: no cover - depende do ambiente
            raise ErroIA("Pacote 'anthropic' não instalado: rode pip install anthropic.") from e
        self._anthropic = anthropic
        timeout = timeout or float(os.environ.get("PROCURERISK_IA_TIMEOUT_S", "30"))
        self._sdk = anthropic.Anthropic(timeout=timeout, max_retries=1)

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


class ClienteOllama:
    """O mesmo contrato do ClienteClaude, com um modelo rodando neste computador (Ollama).

    Nada sai da máquina. A saída estruturada usa o `format` do Ollama, que obriga o modelo
    a seguir o JSON Schema; o raciocínio nativo fica desligado (temperatura 0, resposta direta).
    """

    def __init__(self, modelo: str | None = None, url: str | None = None, timeout: float | None = None):
        self.modelo = modelo or os.environ.get("PROCURERISK_IA_MODELO") or "qwen3.5:4b-q4_K_M"
        self.url = (url or os.environ.get("OLLAMA_HOST") or "http://127.0.0.1:11434").rstrip("/")
        if not self.url.startswith("http"):
            self.url = "http://" + self.url
        self.timeout = timeout or float(os.environ.get("PROCURERISK_IA_TIMEOUT_S", "180"))

    def _chamar(self, sistema: str, usuario: str, max_tokens: int, formato: dict | None) -> str:
        import urllib.error
        import urllib.request

        corpo: dict = {"model": self.modelo, "stream": False, "think": False, "keep_alive": "30m",
                       "messages": [{"role": "system", "content": sistema}, {"role": "user", "content": usuario}],
                       "options": {"temperature": 0, "num_ctx": 8192, "num_predict": max_tokens}}
        if formato:
            corpo["format"] = formato
        req = urllib.request.Request(self.url + "/api/chat", data=json.dumps(corpo).encode(),
                                     headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                dados = json.loads(r.read())
        except urllib.error.HTTPError as e:
            raise ErroIA(f"A IA local respondeu com erro {e.code}.") from e
        except (urllib.error.URLError, OSError) as e:
            raise ErroIA("A IA local (Ollama) não está rodando neste computador.") from e
        except ValueError as e:
            raise ErroIA("A IA local devolveu uma resposta ilegível.") from e
        if dados.get("done_reason") == "length":
            raise ErroIA("A resposta foi cortada pelo limite de tamanho.")
        texto = (dados.get("message") or {}).get("content")
        if not texto:
            raise ErroIA("A IA local não devolveu texto.")
        return texto

    def json(self, sistema: str, usuario: str, schema: dict, max_tokens: int = 1500) -> dict:
        texto = self._chamar(sistema, usuario, max_tokens, schema)
        try:
            return json.loads(texto)
        except json.JSONDecodeError as e:
            raise ErroIA("A resposta não é um JSON válido.") from e

    def texto(self, sistema: str, usuario: str, max_tokens: int = 1500) -> str:
        return self._chamar(sistema, usuario, max_tokens, None)


def criar_cliente() -> Cliente:
    return ClienteClaude()


def delimitar(rotulo: str, conteudo: str) -> str:
    """Delimita conteúdo não confiável; o prompt de sistema manda tratá-lo só como dado."""
    seguro = conteudo.replace(f"</{rotulo}>", f"</ {rotulo}>")
    return f"<{rotulo}>\n{seguro}\n</{rotulo}>"
