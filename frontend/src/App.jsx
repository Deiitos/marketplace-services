import { useState, useEffect } from "react";
import { Box, VStack, HStack, Heading, Button, Text } from "@chakra-ui/react";
import Loginn from "./Pages/Loginn.jsx";
import Cadastro from "./Pages/Cadastro.jsx";
import Prestadores from "./Pages/Prestadores.jsx";
import Perfil from "./Pages/Perfil.jsx";
import PerfilPrestador from "./Pages/PerfilPrestador.jsx"; // ✅ nova página
import Layout from "./Layouts/topbar.jsx";
import { lerSessao, salvarSessao, limparSessao } from "./api.js";

function App() {
  const [usuarios, setUsuarios] = useState([]);
  const [usuarioLogado, setUsuarioLogado] = useState(null);
  const [modo, setModo] = useState("login"); // login ou cadastro
  const [pagina, setPagina] = useState("prestadores"); // controla página logada
  const [prestadorSelecionado, setPrestadorSelecionado] = useState(null); // ✅ novo estado
  const [prestadores, setPrestadores] = useState([]); // lista de prestadores

  const handleLogout = () => {
    setUsuarioLogado(null);
    limparSessao();
    setPagina("prestadores");
  };

  useEffect(() => {
    const sessao = lerSessao();
    if (sessao) setUsuarioLogado(sessao.usuario);

    // O api.js dispara este evento quando o servidor recusa o token (expirou ou é inválido)
    window.addEventListener("sessao-expirada", handleLogout);
    return () => window.removeEventListener("sessao-expirada", handleLogout);
  }, []);

  const handleCadastro = (novoUsuario) => {
    setUsuarios([...usuarios, novoUsuario]);
    setModo("login");
  };

  // Recebe { token, usuario } do login: guarda os dois e atualiza a tela
  const handleLogin = (sessao) => {
    salvarSessao(sessao);
    setUsuarioLogado(sessao.usuario);
  };

  const abrirPerfilPrestador = (prestador) => {
    setPrestadorSelecionado(prestador);
    setPagina("perfilPrestador");
  };

  // ✅ função para atualizar média na lista de prestadores
  const atualizarMediaPrestador = (id, novaMedia) => {
    setPrestadores((prev) =>
      prev.map((p) => (p.id === id ? { ...p, media_avaliacao: novaMedia } : p))
    );
  };

  return (
    <Box minH="100vh" bg="gray.50" display="flex" alignItems="center" justifyContent="center" p={6}>
      {!usuarioLogado ? (
        <VStack spacing={6} w="full" maxW="sm">
          {modo === "login" ? (
            <>
              <Loginn onLogin={handleLogin} />
              <HStack>
                <Text>Não tem conta?</Text>
                <Button variant="link" colorScheme="teal" onClick={() => setModo("cadastro")}>
                  Cadastre-se
                </Button>
              </HStack>
            </>
          ) : (
            <>
              <Cadastro onCadastro={handleCadastro} />
              <HStack>
                <Text>Já tem conta?</Text>
                <Button variant="link" colorScheme="teal" onClick={() => setModo("login")}>
                  Faça login
                </Button>
              </HStack>
            </>
          )}
        </VStack>
      ) : (
        <Layout usuario={usuarioLogado} onLogout={handleLogout} mudarPagina={(p) => setPagina(p)}>
          {pagina === "prestadores" && (
            <Box w="full" maxW="md" bg="white" p={6} rounded="xl" shadow="md" textAlign="center" m="auto">
              <Heading size="md" mb={4} color="teal.600">Pesquisa de Prestadores</Heading>
              <Prestadores
                key={usuarioLogado?.id || "semUsuario"}
                onAbrirPerfil={abrirPerfilPrestador}
                prestadores={prestadores}
                setPrestadores={setPrestadores}
              />
            </Box>
          )}

          {pagina === "perfil" && usuarioLogado && (
            <Perfil usuario={usuarioLogado} onVoltar={() => setPagina("prestadores")} />
          )}

          {pagina === "perfilPrestador" && prestadorSelecionado && (
            <PerfilPrestador
              prestador={prestadorSelecionado}
              usuario={usuarioLogado}
              onVoltar={() => setPagina("prestadores")}
              onAtualizarMedia={atualizarMediaPrestador} // ✅ envia função para atualizar média
            />
          )}
        </Layout>
      )}
    </Box>
  );
}

export default App;
