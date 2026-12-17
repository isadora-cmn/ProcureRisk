"""Servidor HTTP dos testes: igual ao da plataforma, mas quieto quando o cliente fecha a conexão.

O navegador dos testes fecha a página no meio de uma resposta e o servidor padrão imprime
"Exception occurred during processing of request" no meio da saída do pytest. Conexão fechada
pelo cliente não é erro do teste; qualquer outro erro continua aparecendo.
"""
import sys
from http.server import ThreadingHTTPServer


class ServidorTeste(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        if isinstance(sys.exc_info()[1], ConnectionError):
            return
        super().handle_error(request, client_address)
